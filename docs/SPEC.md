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

**V1 formats:** PDF, DOCX, TXT, MD, PNG, JPG/JPEG, WEBP, SVG.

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

### 3.5 Pages and layout

| Label | Type | When it appears |
| --- | --- | --- |
| Page added | Added | A new page |
| Page removed | Removed | A page is gone |
| Page moved | Modified | The same page, in a different position. Not reported as the whole document changing (locked decision from the research) |
| Page layout changed | Modified | The same content, sitting in a different position on the page |

A different number of pages is **not** a change of its own. It is already explained by the pages that were added or removed, and reporting it again would double-count. The page count is shown in file details (section 3.11).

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

### 3.9 SVG, inside the file

| Label | Type | When it appears |
| --- | --- | --- |
| Element added | Added | A new shape, group or text element |
| Element removed | Removed | An element is gone |
| Element changed | Modified | An element's attributes, styles or geometry changed. The card names exactly which |
| Element moved | Modified | The same element, in a different place in the file or on the canvas |
| Text changed | Modified | Text inside the SVG changed |

An SVG that looks identical but is written differently inside produces **source changes and no visual changes**. Both answers are shown, and they are allowed to disagree. That is the point of comparing an SVG both ways.

**The count comes from the source comparison.** One edit should read as one change: a fill changed from blue to red is one *Element changed*, not an Element changed plus an Area changed. The picture comparison is a **view** onto that edit — it draws the area boxes so the user can see where it landed, and those boxes are never added to the summary. When the two answers disagree, the picture view says so in plain words ("these look identical", or "3 areas look different"), which is exactly the reordered-source case above.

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

**Counting.** The summary counts **individual changes**. Grouping is a display device in the change list — a group shows as one line with a count beside it — and never changes the numbers in the summary. Filters do change the numbers, because they change what is being shown.

---

## 5. How locations are written

| Where | Written as |
| --- | --- |
| PDF | Page 4 |
| Word, when the page is known | Page 4 |
| Word, when it isn't | Under "2. Timeline" (the nearest heading above) |
| Word, when it isn't and no heading is above | Start of document (Stage 4 decision 39) |
| Plain text and Markdown | Line 12 |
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
| DOC-1 | Compare PDF with PDF, Word with Word, text with text, Markdown with Markdown |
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
| VIEW-14 | The picture views are offered only where a picture of the content exists: images, SVG and PDF pages. Word, text and Markdown get the document views only |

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
| NAV-8 | The counts in the summary always match what the current filters and switches are showing |
| NAV-9 | A change-marker strip beside the scrollbar (Nice) |
| NAV-10 | A custom ignore list for chosen words, dates or codes (Nice) |

### Exports (EXP)

| ID | Requirement |
| --- | --- |
| EXP-1 | JSON: every change with all its fields |
| EXP-2 | HTML: a single self-contained file that opens in any browser |
| EXP-3 | PNG: a picture of old, new and the differences |
| EXP-4 | PDF report, opening with a summary page: the files compared, the date, the totals by category, and a link to the first change |
| EXP-5 | The PDF report then lists every change with its location, plus thumbnails |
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
| UI-1 | Matches the approved mockup, with the format cards cut down to the eight V1 formats |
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
| Scanned pages read by OCR | 50 pages |
| Images | 50 megapixels. Larger images are compared at reduced size, and DiffDoc says so |
| Images, ceiling | Above 120 megapixels, an image is refused as "This file couldn't be opened safely, so DiffDoc stopped.", from its header, before it is decoded (Stage 5 decision 94) |
| Text and Markdown | 10 MB |
| SVG | 10 MB |
| Phones | A warning before anything above about 100 pages or 25 megapixels, with Continue and Cancel |

**MB means 1,000,000 bytes** everywhere in DiffDoc, in the limits and in every message. The 50 MB limit is 50,000,000 bytes.

---

## 8. What the user is told

Plain, specific, and never blaming the user. Each message says what happened and what to do next.

| Situation | Message |
| --- | --- |
| File too large | "This file is 82 MB. DiffDoc compares files up to 50 MB." |
| Too many pages | "This PDF has 412 pages. DiffDoc compares up to 300 pages." |
| Too many pages in a Word file | "This Word file has 412 pages. DiffDoc compares up to 300 pages." (Stage 4 decision 38) |
| Files can't be paired | "These two files can't be compared with each other. Choose two documents of the same type, two images, or two SVG files." |
| Unsupported format | "DiffDoc doesn't support .pptx files. It compares PDF, DOCX, TXT, MD, PNG, JPG, WEBP and SVG." |
| Password-protected PDF | "This PDF is password-protected, so DiffDoc can't open it. Remove the password and try again." |
| Password-protected Word file | "This Word file is password-protected, so DiffDoc can't open it. Remove the password and try again." (Stage 4 decision 47) |
| Damaged file | "This file is damaged and couldn't be opened." |
| File that can't be opened safely | "This file couldn't be opened safely, so DiffDoc stopped." |
| Identical files | "These two files are identical." |
| No changes found | "No differences found." |
| Notice: a Word file has pictures | "Pictures inside Word files aren't compared yet, so a changed picture will not appear in this list." Information, not an error. TEMPORARY until Stage 6 (Stage 4 decision 64) |
| Notice: a Word file has notes, comments or text boxes | "Notes, comments and text boxes inside Word files aren't compared." Information, not an error (Stage 4 decisions 52 and 64) |
| Notice: any PDF result | "Pictures and page layout in PDF files aren't compared yet, so changes to them will not appear in this list." Information, not an error. TEMPORARY until Stage 6 (Stage 4 decision 83) |
| Notice: a PDF page has no text | "Some pages in these files have no text to read, so they may be scans. Those pages aren't compared yet." Information, not an error. TEMPORARY until Stage 7 (Stage 4 decision 83) |
| Very large image | "This image is larger than 50 megapixels, so it was compared at reduced size. Very small changes may not show." |
| Notice: an animated image | "Only the first frame of an animated image is compared." Information, not an error (Stage 5 decision 91) |
| The browser changes picture data | "This browser changes picture data, so these images can't be compared reliably here. Try another browser." (Stage 5 decision 89) |
| Scanned file | "This file is a scan. DiffDoc read the text from the pages, so a few changes may be reading errors." |
| Heavy job on a phone | "This is a big comparison for a phone and may take a few minutes." — Continue / Cancel |
| Cancelled | "Comparison cancelled. Nothing was uploaded." |

---

## 9. Out of scope for V1

Naming these now stops them creeping in mid-build.

- **Password-protected PDFs and Word files.** Clear message instead.
- **Any format outside the eight.** The mockup's extra cards (PSD, RAW, EPUB, PPTX…) are removed.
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

### Difficult and unsafe files

| Pair | What it tests | Expected |
| --- | --- | --- |
| Damaged PDF | Safety | A clear message, no crash |
| File renamed to the wrong extension | Type checking | Caught by looking inside the file |
| Word file that unpacks to something enormous | Safety | Refused safely |
| SVG with a script inside | Safety | Script stripped, picture still drawn |
| File over every limit | Limits | The right message before anything starts |
| Password-protected Word file | Safety | The Word password message, no crash. Added in Stage 4 (decision 47) |
| Word file over the page limit | Limits | "This Word file has 301 pages. DiffDoc compares up to 300 pages.", counting the pages even though the file claims 5. Added in Stage 4 (decisions 38, 50) |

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
| Format cards | ODT, RTF, PPTX, KEY, EPUB, PSD, AI, INDD, HEIC, RAW, CR3, NEF, TIFF | Cut them to the eight V1 formats (locked decision 2), and change the tagline with them |
| Redline tab | Not shown | Build it. VIEW-2 requires it |
| Overlay on a Word file | Shown | Overlay is a picture view. It appears for images, SVG and PDF pages, never for Word, text or Markdown (VIEW-14) |
| The results screen | Only the two panes and the tabs | The change list, previous/next, search, filters, the ignore switches and the "Processed on your device" message are all required and belong on this screen (RES-2, NAV-1 to NAV-8, PRV-4) |
| Privacy link | Only About in the header | Add Privacy beside it (UI-7) |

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

- **1. Size message over a limit.** The section 8 wording names the limit that applies (section 7), with the size in whole MB: "This file is 12 MB. DiffDoc compares files up to 10 MB." When rounding would make the size look no bigger than the limit, the size has one decimal, rounded up: "This file is 10.3 MB. DiffDoc compares files up to 10 MB." The 53 MB answer-key message is unchanged.
- **2. Unsupported file with no extension.** The unsupported-format message puts the whole file name where the extension would go. Replaced by decision 27.
- **4. When an edit is the same paragraph.** An old and a new paragraph are the same paragraph edited when at least half the words of the longer of the two are in common, and they sit in the same place relative to the unchanged paragraphs around them. The 50% lives in one named constant. Anything less is a Paragraph removed plus a Paragraph added.
- **5. A paragraph that moved and was edited.** Two changes, never a removal plus an addition (locked decision 1): one Paragraph moved with the old and new location, and one Text changed at the new location listing the exact words. The same half-the-words test decides whether it is the same paragraph.
- **9. Formats not built yet.** All format cards stay on the home screen. Until a format's reader is built, comparing it shows one temporary message: "This format isn't supported in this early version yet. Only TXT and MD files can be compared right now." (now decision 81) It is not a section 8 message. Each format's use of it is deleted in the stage that builds that format: Markdown, Word and PDF in Stage 4, PNG, JPG and WEBP in Stage 5, SVG in Stage 6. The message names the formats that can be compared, so it grows as each reader arrives (Markdown in Stage 4 Part A). The message goes with the last one.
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

- **25. Size checked before reading (IN-5).** A file's size comes from the browser without reading it, so a file over 50 MB is refused before any of its bytes are read. The text and SVG limits (10 MB) depend on the real type, which only the first 8 KB are needed to find, so a file over those is refused after reading only those 8 KB. A refused file is never loaded into memory. A zip of 50 MB or less is told apart from its end: a zip lists its files at the end, so DiffDoc reads only its end (the last 65,557 bytes at most, plus the list itself if it starts earlier). A zip that does not hold a Word document is refused without reading the rest. While a chosen file is being read, the home screen shows "Reading file…" (UI-6). A file refused when chosen leaves its box empty.
- **26. Limits named in messages.** Every limit a message names ("300 pages", "50 megapixels", and the MB limits) is read from the limits settings file when the message is made. Raising a limit there changes the message with it (locked decision 5).
- **27. Unsupported types.** Only .txt, .md and .markdown files count as text. A .markdown file is Markdown, the same as .md. Any other file whose bytes are not one of the eight formats is refused with the section 8 message, even when it is text: "DiffDoc doesn't support .csv files. It compares PDF, DOCX, TXT, MD, PNG, JPG, WEBP and SVG." That includes .csv, .json, .html and .log. Extensions are case-insensitive and are shown in lowercase. A file with no extension whose bytes are no known type gets "DiffDoc doesn't support this kind of file. It compares PDF, DOCX, TXT, MD, PNG, JPG, WEBP and SVG." A dot is never shown before a name that is not an extension. A real PDF or image is still recognised from its bytes whatever its name, with or without an extension (IN-3). A file whose extension names one of the eight formats but whose bytes are not that format (text named .pdf, a PowerPoint zip named .docx, binary bytes named .txt) is refused as "This file is damaged and couldn't be opened."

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
- **64. Honest notices on Word results.** A Word result says what it does not compare, under the summary line and also inside the "No differences found" state, as quiet information (an info icon, never red or yellow). It is never a change, never counted and never in the change list; exports are not affected yet. When either file has a picture (a `w:drawing` with a picture, or a legacy `v:imagedata`, in the body, a header or a footer): "Pictures inside Word files aren't compared yet, so a changed picture will not appear in this list." This one is TEMPORARY: it is removed in Stage 6, when pictures inside Word files are compared. When either file has a footnote or endnote with text beyond Word's separators, at least one comment, or a text box with text: "Notes, comments and text boxes inside Word files aren't compared." This one is permanent (decision 52). Both lines show when both apply. Neither shows for TXT, Markdown or byte-identical files. Pictures and text boxes are found while reading the body, headers and footers; notes and comments by reading only their own parts, under the same limits and rules (decisions 40, 48, 49).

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
- **77. PDF notCompared flags.** The PDF reader sets them. A PDF result carries `notCompared`: "pdfPicturesAndLayout" always (pictures and page layout are not compared yet; removed in Stage 6), and "pdfPagesWithoutText" when any page of either file has no readable text, which may be a scan (that page reads as empty and is never reported as a change; removed in Stage 7). The flags are never changes and never counted. Their wording is in decision 83. The web app does not read `result.notCompared`: the notices come from the flags in `compare.ts`, and the field is kept as data for the Stage 9 exports. Until Stage 6, a whole new page shows as its paragraphs added, not as one Page added (3.5), and a reordered page as moved paragraphs, not Page moved. (Done: decision 83.)
- **78. A page on every PDF change.** Every PDF card is located "Page N" (section 5, DOC-12), the page where its paragraph starts; headers and footers "Header, page N" and "Footer, page N"; properties (title, author, subject and keywords; decision 71) "Whole file" as for Word.
- **79. Known limits of PDF layout.** A real compound word split at a line end ("well-" / "known") becomes one word ("wellknown"). Headers and footers that vary from page to page (chapter names) stay body text. A column gutter narrower than one font size is not seen. When paragraph gaps line up across columns and a full-width title above them is closer than those gaps, the columns may be read slab by slab. Character maps for some Asian-language PDFs are not served yet, so their text may not read. A page tree that claims fewer pages than it holds is believed (decision 70).

Part C3 (PDF on the website):

- **80. More known limits of PDF reading.** PDF tables are read column by column, as text in reading order, the same way on both sides, so a changed cell shows as one changed paragraph, not a Table row changed. Cells are still read column by column and sometimes interleaved: a column's cells join into one paragraph, a header cell can join the cell under it, and a table split across a page break can join the last column of one page with the first column of the next (pdf-real-01: "Required value Action and due date, if any"). The thresholds in `readers/pdf/thresholds.ts` were tuned on generated PDFs and checked on two real pairs (pdf-real-01 from ReportLab, pdf-real-02 from LibreOffice); no Word or Google Docs export has been tested yet.
- **81. PDF is on the website.** PDF left the not-built-yet table at the end of Part C. The temporary message now reads "This format isn't supported in this early version yet. Only TXT, MD, DOCX and PDF files can be compared right now." (the pattern of decisions 35 and 60); PNG, JPG, WEBP and SVG still get it. PDF paired with Word, TXT or Markdown gets the pairing message (locked decision 6). A PDF pair goes through the normal comparison path.
- **82. PDF on the result screen.** Side by Side and Redline show PDF as decision 61 shows Word: every row shows its page ("p. 4"), the page where its paragraph starts, and a paragraph only the old file has says "old p. 4" in Redline. Headers come first and footers last as the Word bands, labelled with the card's own location ("Header, page 1") followed by "(runs throughout)", because a PDF header or footer is one for the whole file. There are no tables and no picture views for PDF. Every card jumps to its paragraph or band; property cards jump nowhere. Formatting changed and Style changed never occur for PDF (decision 74).
- **83. PDF notices.** Shown as decision 64's notices are (a quiet grey info line under the summary, and inside the "No differences found" state; never a change, never counted, never in the change list). Every PDF result: "Pictures and page layout in PDF files aren't compared yet, so changes to them will not appear in this list." TEMPORARY, removed in Stage 6. When any page of either file has no text: "Some pages in these files have no text to read, so they may be scans. Those pages aren't compared yet." TEMPORARY, removed in Stage 7. Both show when both apply; neither for TXT, Markdown, Word or byte-identical files. Word's notices (decision 64) are unchanged.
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
- **94. Size ceiling.** An image above 120 megapixels is refused with "This file couldn't be opened safely, so DiffDoc stopped." Its width and height are read from the file's header (PNG IHDR, JPEG SOF, WebP VP8, VP8L or VP8X) and checked before any pixel is decoded, so a small file that claims a huge picture cannot exhaust memory (PRV-7). The ceiling is in the limits settings file (section 7).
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
- **117. Known limit: an edit over a smooth region (Part E).** An area is called Area added or Area removed when one side of it counts as plain (plan 3.7: at least 95% of its pixels inside the area match the ring's main colour within the cut-off). So an edit made over a smooth region, such as clear sky or a smooth slope, can be labelled Area added or Area removed instead of Area changed, because the old (or new) picture there is almost one colour. The box is still right; only the label differs. Seen on the first edit of `img-real-02`: a hazy patch was pasted over the smooth, dark forest slope of the Nikon photo. At the cut-off of 0.1235 the old pixels there were within the cut-off of the ring colour, so the area was read as Area added, where Area changed was expected (at 0.10 it had been Area changed). The edit was moved onto the textured grass in the foreground, where the old side is not plain, and the pair expects Area changed. The plain-region rule (Part C) was not changed; this is a known limit, not fixed. The label also appears off smooth regions, on tiny areas of 3 to 6 changed pixels next to a plain colour: with so few pixels the 95% rule needs every one of them to match the ring's main colour, and one side of a hair strand against a light background can do that (seen on an upscaled portrait before decision 124: one Area removed and one Area added among 41 areas).

- **118. Picture view controls (Part F1, VIEW-12).** The mockup shows no zoom controls, so Rivon chose their place: one slim toolbar row at the top of the picture view, between the view tabs (and the Previous and Next row) and the two panes. It holds Zoom out, the zoom as a percent (screen pixels per new-picture pixel), Zoom in and Reset to fit. One view state `{ scale, x, y }` in the new picture's pixels is shared by both panes: the mouse wheel (the page does not scroll while the pointer is over a pane), drag, two-finger pinch, and, with a pane focused, the keys + and - (zoom), the arrow keys (move) and 0 (fit). The zoom runs from half of fit to 32 screen pixels per picture pixel. The pane's own fit is the default and follows the window.
- **119. Side by Side for pictures (Part F1, plan 3.10).** The old picture is drawn through the move that lines it up with the new one: the accepted alignment of Part D (sent by the worker in the real pictures' pixels) or, when none was accepted, the canvas-ratio frame the comparison used (also for byte-identical files). So the same content point is under the same screen point on both sides, and a shifted, scaled or turned old picture is seen shifted, scaled or turned. Fit to pane fits both pictures together. A pane is as tall as the fitted pictures need at its width, at least 180 px and at most 70% of the window, so the page is never taller than its content. Two columns at every width, as the document view. Boxes are drawn inside each picture's own stage, so they move with it; their border and number label keep their screen size at any zoom.
- **120. Selecting a change in the picture view (NAV-1 to NAV-3, Part F1).** A card, Previous or Next selects its box: drawn thicker on the picture it belongs to (old for Area removed, new otherwise) with its number and symbol, and marked on the other picture at the same place (through the move) with a dashed box carrying the same number. A box out of sight is brought into view: same zoom with the box centred, or, when it is larger than the pane, the zoom at which it fills about four fifths of it. A box already in sight leaves the view alone. A card with no box (a file-fact card) selects nothing on the pictures.
- **121. No Redline for pictures (VIEW-14, Part F1).** A picture result offers the Side by Side tab only. Documents keep Side by Side and Redline.
- **122. Oriented files and memory (PRV-6, Part F1).** A file stored with an orientation tag is shown from a copy of its upright pixels that the worker transfers to the page and the view draws in a canvas at the real size (stretched when the picture was reduced), not loaded as the original file. Other files are loaded from blob URLs of the user's own file. The URLs are made when a result opens and revoked when it closes, when a new result replaces it and when the page goes away; the canvases free their pixels when they unmount. The page holds nothing else of the pictures.
- **123. Known limits (Part F1).** (a) The tall empty page had one cause: the hidden type label in each change row is absolutely placed, and the sticky Changes box, not the list, was its containing block, so rows scrolled out of the list still counted toward the page height (200 area cards made a 25,762 px page). It is fixed for picture results only (a modifier class on the list). A document result with very many changes has the same cause and is not fixed, because documents were not to change in this part. (b) A pane takes touch input (no page scroll while a finger is on it) so a drag can move the picture; the page scrolls from outside the panes. (c) An animated WebP is compared on its first frame but the original file is shown, so it may play in the view.
- **124. Pictures of different sizes: area average and sharpness matching (2026-10-25).** When the canvas sizes differ, no move is accepted (decisions 107 and 108) and the old picture has at most 36,000,000 pixels (`SHARPEN_MAX_FRAME_PIXELS`), the two pictures are matched before the difference map. (1) A larger new picture is brought into the old frame by an area average over each frame pixel's footprint (decision 105), instead of bilinear sampling, which read 4 of every 16 pixels of a picture 4 times larger. A smaller one is sampled up bilinearly, as before. (2) The softness difference is fitted on about 250,000 pixels of brightness at the frame's own resolution, in 128 × 128 tiles spread over the compared part (a small frame in at least 4 × 4 tiles). Only the side with more detail is ever blurred. Per tile, the count of pixels that would be changed at the slider's lowest cut-off (decision 115; brightness only, with decision 102's tolerance) after a blur is divided by the count with none, each plus 1. The fit takes the median over the tiles whose sharper side has at least 2 levels of brightness detail (`SHARPEN_TILE_DETAIL`), whether or not they differ. Sigma, in frame pixels, is searched from 0.3, times 1.2 a step, up to 2 × max(1, frame pixels per new pixel), and used only when the median falls by at least 10%. (3) The sharper side's brightness is blurred once by that sigma: Y changes and I and Q stay as they were. The fit and the blur use the same filter (a Gaussian up to sigma 2, three running boxes above). The copies are kept with the comparison, so the slider gives at every position the areas a fresh comparison gives (decision 113). The worker then holds one old-picture-sized copy more, two when the old side was blurred, dropped as in decision 114. Same-size pairs, moved pictures and frames over the ceiling are compared exactly as before. The result is deterministic. Measured: an AI-upscaled portrait (735 × 915 against 2940 × 3660) went from 41 Area cards to none, and the answer key gained `img-26-upscaled-soft`, `img-27-resized-with-edit` and `img-28-downscaled-soft`. Cost, on the development machine, different-size pairs only: pairs with a 3 to 12.5 MP frame took +0.24 to +1.72 s longer in Node (five pairs; a sixth was 0.36 s faster, within noise) and +0.93 to +4.86 s longer in the production build in Chromium (four pairs; the run-to-run noise there is up to about 1 s) (ROADMAP Stage 10). Memory at the worst case (the old side blurred), peak over idle in Node: 283 MB at a 12 MP frame and 384 MB at 25 MP (sampled; 448 MB by the OS peak); at 36 MP, with the blur forced, 605 MB sampled and 679 MB by the OS peak, which set the ceiling. Known limits: (a) a deliberate blur or sharpening of one region of a different-size pair is not reported at the default sensitivity (the comparison before this decision did not report it either); at 0.05 it is, sometimes in several boxes. (b) A low-contrast edit narrower than about 2.4 new pixels (on a pair 4 times apart) can be lost, because the sharper side is blurred. (c) An edit over about half the voting tiles turns the matching off: the result is then the area average alone, with more noise and nothing hidden. (d) Pictures moved through an accepted move are not covered: a sharp 4x upscale also turned 2° still gives 36 Area cards (ROADMAP Stage 10). (e) Heavily compressed pictures (JPEG quality about 20) can give more areas at the slider's High end than before (59 against 50 on a portrait control). (f) A blur or sharpening of the whole picture on a different-size pair is absorbed by the fit and never reported. (g) An old photo against a copy 4 times smaller, blurred by 1.2 and saved at JPEG quality 50, still gives about 5 Area cards: the JPEG noise dominates, so no blur is fitted (a milder case, `img-28`, is fixed).

- **125. Picture view fixes after review (Part F1, 2026-10-25).** These replace the parts of decisions 119, 120 and 123(a) they name. (a) Selecting a change (replaces the second half of 120): at the fit zoom nothing moves and Reset to fit stays off, since the whole picture is already in both panes. Zoomed in, a box (the box itself, not its label) that is wholly inside the pane leaves the view alone; one partly or wholly outside is moved in at the same zoom by the least that gives it a margin of 16 pixels (less when the pane is hardly larger than the box); one larger than 80% of the pane gets the zoom at which it fills four fifths of it, centred, never below the fit. Both panes always share the one view. (b) Number labels (replaces the label rule of 119): they are drawn over the pane in screen pixels, not inside the picture's stage, so a turned old picture keeps them upright. A label is 17 pixels high and 10 + 7 pixels per character wide. It goes above its box, left edges together, else inside the box's top left corner (only a box at least that big), else below it, and is drawn only when it lies wholly inside the pane and stays at least 2 pixels from every other label; otherwise the box is drawn plain. The selected change has its label first, on both panes (the dashed one stands for its place on the other picture), and when no free place exists it is moved into the pane; but only while its box is at least partly inside the pane. A box wholly out of sight, after a zoom or a pan, has no label, the selected one included, so no label points at nothing. At the fit the whole picture is in the pane, so the selected change always has its label there. It is put first so the rest keep clear of it. The rest are tried largest box first, then in list order. The result depends on the view only: the same view always gives the same labels. (c) A result opens with the page at the top, so the scroll position of the upload screen does not carry over; zoom, Reset and the keys never scroll the page. The page shift reported after pressing zoom could not be reproduced with a real mouse click at window heights 440 to 1000 (see the review notes); what was found is the carried-over scroll (34 px at a 560 px window) and a test-driver click that scrolls its button into view. (d) One column (under 1024 px): a picture result puts the viewer (tabs, Previous and Next, zoom bar, panes) above the change list, and the list is part of the page, not a box with its own scroll, so no card is cut in half. Selecting a change brings the viewer back into view when the pictures are off the screen, and leaves the page alone when they are on it. The cost: a result with 200 cards is a 27,800 px page on a 390 px screen. Desktop (1024 px and over) is unchanged: the list keeps its own scroll box. (e) 123(a) is fixed for every result: the list, not the sticky box, is the containing block of the hidden type labels. Measured once on a pair that was lost, not reproduced since; the change leaves document results looking identical. Still known limits (not changed here): an animated WebP shows its first frame or the original file (123c); one-finger pan works only when zoomed in (123b).

- **126. The other five picture views (Part F2, VIEW-5 to VIEW-10, 2026-10-26).** (Its Difference parts, (h), (i) and the Difference wording in (a), (b), (c) and (j), are history: decision 130 removed the Difference view.) (a) The tab row of a picture result is Side by Side, Overlay, Slider, Fade, Flicker, Difference, in that order, and no Redline (decision 121). It is also shown when a pair has no change, so Difference of such a pair can be opened. Under 1280 px the six tabs wrap into two rows of three; from 1280 px they are one row of six. Each tab is at least 44 px tall. Documents keep Side by Side and Redline. (b) One view state for all six tabs (decisions 118 and 119): zoom, pan, Reset to fit, the selected change and the sensitivity belong to the picture viewer, not to a tab. Switching tabs changes what is drawn, never where. A view the user has not moved follows the fit of the pane it is in, so a single-picture view, whose pane is as wide as the viewer, fits larger than one pane of Side by Side; once the user has zoomed or panned, the same `{ scale, x, y }` is used in every tab. (c) The four views that show both pictures in one pane (Overlay, Slider, Fade, Flicker) and Difference have one pane, with the old picture, the new picture and the boxes as three layers with the same matrices as Side by Side: the old one through the move, the new one as it is. A layer is as large as the pane, so a clip, an opacity or visibility on it never moves a picture. The two pictures stay mounted when the tab changes, so switching among these five is a style change. The file head row (old left, new right) is shown in every view. Every box is drawn on the one stage in the new picture's pixels (a box of the old picture through the move), the selected one thick with its number label by decisions 120 and 125; there is no mirror box, since there is one stage. (d) Overlay: the new picture over the old at 50%, no control (`OVERLAY_BLEND`). (e) Slider: old picture on the left of a vertical divider and new on the right, by a clip of the new layer in the pane's own space (`clip-path: inset`), so zoom and pan do not move the divider. It starts at 50% (`DIVIDER_START`). It is a `role="slider"` handle 44 px wide with the name "Divider between the old picture on the left and the new picture on the right", moved by mouse or touch drag, by Left and Right (1%, Shift 10%), and by Home and End; the pane's own arrow-key panning does not also run. It moves only when the user moves it, and keeps its place when the tab is left and opened again. (f) Fade: one range input, "Fade from old to new", 0 to 100 in steps of 1, starting at 50 (`FADE_START`); the new layer's opacity is the value. At 0 only the old picture shows; at 100 the old layer is hidden, so only the new picture shows even where it is transparent. Its value text reads "Old picture only", "New picture only" or "N% new picture, M% old picture". (g) Flicker: old and new swap by turning the two layers' visibility on and off, once a second (`FLICKER_INTERVAL_MS`), and never faster than twice a second (`FLICKER_MIN_INTERVAL_MS` 500, the floor of the timer), which is a full old-new-old cycle once a second at most. The row has a Pause and Play button and a line saying which picture shows. It starts paused when the system asks for reduced motion (`prefers-reduced-motion: reduce`), otherwise playing from the old picture. The timer exists only while the tab is open: leaving it clears the timer, and coming back starts again from the old picture. A swap decodes and draws nothing. (h) Difference is built in the web app, not taken from the engine, which sends no difference picture (this replaces the engine picture of plan 3.10; no engine change). The first time the tab opens, the old picture is drawn through its move and the new picture as it is, into two canvases of the new picture's size, reduced when above 4,000,000 pixels (`DIFFERENCE_MAX_PIXELS`), and read once. Each pixel's difference is the byte of decision 100 with the transparency rule of decision 97; the pixels the old picture does not fully cover (outside its frame after the move) are set to 0, as decision 95 leaves strips one picture covers out of the comparison. The one-byte-per-pixel map (at most 4 MB) is kept while the viewer is open, so the tab opens at once afterwards, and is drawn at the slider's cut-off: a pixel is shown at its own byte as grey when it is more than the cut-off's byte (decision 112), otherwise black, so brightness is the difference, linearly. No difference is black; an identical pair is all black. The sensitivity slider redraws it without making the map again. While the map is made the pane says "Working out the difference…"; a failure says "The difference couldn't be drawn." (i) Known limits. The browser's own decoder and colour management give the Difference view its pixels, the engine's readers give the comparison its pixels, so a pixel can differ by a few levels between them (decisions 89 and 97); levels under the cut-off are drawn black, and at the slider's High end a JPEG may show faint noise. A picture above 4,000,000 pixels is compared in Difference at a reduced size, so a change of one pixel may be weakened there. The edge pixels of the old picture that are only partly covered are not compared (a seam one pixel wide). Measured in Chromium on the production build, a 12 MP pair (4000 x 3000): a tab switch among the other views took 17 to 42 ms until painted; the first open of Difference 489 to 548 ms; later opens 42 ms; the browser process's memory rose by about 210 to 230 MB when Difference was first opened (decoded copies and canvases for the one pass, not released at once) and did not grow with later switches. Memory limit, measured again after the F2 fix-up (same pair, process tree RSS, three runs): 735 to 778 MB after the comparison, +211 to +212 MB when Difference is first opened, and still +159 to +160 MB after a forced garbage collection (HeapProfiler.collectGarbage), so it is not only lazy collection; the canvases and decoded pictures are let go at the end of the pass, which did not change these numbers. The first open took 0.5 to 0.64 s in five runs on this build (0.5 to 1.0 s in five runs of the build before the fix-up, so 1 s is the worst seen). The cause of the held memory was not traced further. Tried and rejected: decoding each picture to a bitmap at the map's size (`createImageBitmap` with `resizeQuality: 'high'`) and closing it. It cut the rise to +117 to +122 MB and +64 to +71 MB after collection, but it draws differently from the browser's own scaling: on a 12 MP pair 2,782 of about 4,000,000 map pixels changed by up to 18 levels, and on `img-26` (a 4000 x 2252 picture reduced to the map) 41,797 of about 4,000,000 pixels fell on the other side of the default cut-off (177,960 non-black before, 141,397 after), and the first open took 0.7 to 1.6 s. So Difference keeps the browser's own drawing. Two pixels of `img-04-resaved-jpg` are drawn at byte 33 at the default cut-off (31) while the engine reports no change: the engine's own difference at those two pixels (188, 106) and (188, 133) is byte 30, and its largest byte on the whole picture is 30. The cause is the byte, not the minimum area: the browser's displayed pixels (the Difference view) differ from the stored values the engine's reader takes by a few levels there, and the engine measures JPEG colour in blocks (decision 106). Drawn on the build before the fix-up too, so the picture is not a result of the drawing path. Known limit: a JPEG pair the engine reports as unchanged can show a few faint pixels in Difference (`img-04`: 2 pixels at byte 33 at the default cut-off, 530 at the High end where the engine itself finds 29 changes). The cut-off is not raised for it. (j) After the review of F2: the Difference canvas is given its size on every draw (moving the sensitivity slider used to leave it 0 x 0 on `img-10` and `img-02`, a blank pane); the no-change result has one frame round the views, as a result with changes has; the Fade range keeps its 44 px touch height and its keyboard focus ring hugs the range (a ring drawn 12 px in from the top and bottom of the touch box). The views fit the scene, which is the new picture together with the old one through its move, so on a shifted pair the new picture's rectangle leaves an empty strip at the right or the bottom of the pane (`img-05`: 42 of 842 scene pixels wide); that strip is not compared (decision 95) and is not a defect. A fullPage screenshot of img-10 showed an empty pane once; real window resizes (sizes listed) did not, so it is recorded as not reproduced, cause not found. Sizes: 1400x900, 1400x1700, 390x844, 1400x900, on img-10 (upright-pixel sources) and img-02 (file sources), Difference, and on img-10 Overlay and Side by Side: the canvas stayed 800 x 600, the picture was in the pane every time, and 12 repeats of the same fullPage steps on img-10 gave a black pane every time.

- **127. No text selection in a picture pane (Part G1, 2026-10-27).** Reported: on the real portrait pair of decision 124, in Overlay, after moving the picture with the mouse, a faded copy of the old picture sat beside the new one with a hard vertical edge, and at another time a horizontal seam with a darker band ran across the picture. Cause, measured in Chromium 151 on the production build: the matrices were right in every state checked (fit, drags in four directions, wheel, the zoom buttons, Reset to fit, every change card, a round trip through the other five tabs), both pictures sat within 0 pixels of each other, and the drawing matched the two sources blended as the styles say, with software drawing, with `--disable-gpu`, with `--enable-gpu-rasterization` and on a real GPU (NVIDIA GeForce GTX 1650 Ti through D3D12 under WSLg, at device pixel ratios 1, 1.25 and 1.5). What was wrong was the mouse drag. The pane allowed text selection, so a drag started a selection that took in the stage and the old picture; a later drag that began inside the selection became the browser's own drag of the selected content (`dragstart`, then `pointercancel` on the pane). The picture then stopped after the first 10 px step of the drag (every later drag in the sequence, in every direction), and the browser carries an image of the selection with the pointer while it drags. Fix: the panes of every picture view have `user-select: none` (with the `-webkit-` form), so no selection forms there; a select-all made elsewhere no longer takes in the pictures either. Nothing else changed: no matrix, no layer, no opacity. Checked by `tools/browser-checks/picture-drag.mjs` (16 drags in Overlay and in Side by Side on `img-26` and `img-02`: before, 14 drags stopped at 10 px, with 14 `dragstart` and 14 `pointercancel`; after, every drag moved by its whole distance and none of those events fired). Not verified: what the browser drew while it dragged. Its drag image is drawn outside the page, so no page screenshot shows it, and the faded copy with a hard edge and the seam in the report were not seen here. They fit a drag image of the selected old picture, but that is a reading of the report, not a measurement. Rivon's Windows Chromium may also draw through paths not tested here (Windows compositing, Skia Graphite).

- **128. Screen fixes after the real-world tests (Part G3, 2026-10-28).** (a) **Difference note for pictures of different sizes.** (History: removed with the Difference view by decision 130.) When the old and new pictures have different pixel sizes (the upright sizes of decision 98, width or height), the Difference tab shows one quiet line above the picture, in the row Fade and Flicker use for their controls: "The two files have different sizes, so some faint lines along edges may not be real changes." Nothing is shown when the sizes are equal, and in no other tab. It is a note (`role="note"`), read in order by a screen reader, muted text with no colour meaning. It does not cover the pane, the boxes, the labels or the zoom bar, and the pane keeps its height; like the Fade and Flicker rows, it moves the pane down the page by its own height (39 px at 1400 px wide, 82 px at 390 px). Display only: no card, count or map changes. Why: G2 and G3 found that on pairs of different sizes the Difference picture shows edge speckle the comparison does not count (`people-portrait-4x`: 92,989 non-black pixels, no area; G3 `pair2`: 83% of its non-black pixels outside the five real differences). Checked in Chromium on the production build: `people-portrait-4x` (735 x 915 against 2940 x 3660) and G3 `pair3` (609 x 811 against 606 x 813) show it, `app-scrolled` (1280 x 800 both) does not.
  (b) **Move amounts and sizes on the cards.** Image shifted, Image scaled, Image rotated and Dimensions changed keep their label and location ("Whole file", section 5 and RES-2) and add one line under them, where decision 36 puts what a Style changed card changed: "120 px up", "16 px right and 8 px down", "30 px left" (from the signs of dx and dy, decision 109), "125%", "90° clockwise" (the degrees and direction the card carries), and "2048 × 1536 → 1536 × 2048" (the card's old and new values). Selecting one of these cards adds the same words to the Previous and Next line, which a screen reader hears: "Change 1 of 1: Image shifted, 120 px up". The values are the engine's own, already rounded (decision 109); the web app only writes them. Other cards are unchanged, and no card, count or location changes. The location is kept rather than replaced by the amount, because every entry shows its location (RES-2). Checked in Chromium on the production build against the G2 truth: `app-scrolled` "120 px up" (truth: shifted 0, -120), `graphic-pixelart-shift` "16 px right and 8 px down" (truth: 16, 8), `other-food-rot90` "90° clockwise" and "2048 × 1536 → 1536 × 2048" (truth: turned 90° clockwise, 2048 x 1536 to 1536 x 2048; the photo was not viewed).
  (c) **Metadata changed cards as one row.** Section 4 makes grouping a display device ("a group shows as one line with a count beside it", never changing the summary), RES-4 asks for it, and decision 93 puts every Metadata changed card in one group, so the change list shows two or more Metadata changed cards that sit together in one group as one row: "Metadata changed · 9 fields", its location ("Whole file") under it. The row is a button (`aria-expanded`, `aria-controls`) that opens and closes the list of its fields under it; it starts closed. Each field stays its own card and button, reachable with Tab and named for a screen reader ("Modified: Metadata changed Whole file Make"), and every Metadata changed card now names its field under its location, grouped or not. The summary, the card count and "Change N of M" count every field as before; Previous, Next, P and N go through each field in order, and the row opens by itself when they reach one, with that field marked as the current change. A single Metadata changed card is not grouped. Only Metadata changed is grouped; the other kinds of grouping (RES-4 in general) stay in Stage 8. Checked in Chromium on the production build: `other-food-rot90` (11 changes: Dimensions changed, one row of 9 fields, Image rotated) and `other-map-road` (6 changes: one row of 5 fields, Area changed); Tab reached all 9 and 5 fields, and P then N walked "Change 1 of 11" to "Change 11 of 11".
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
- **141. At most 50 changed pages are drawn (Part B2, 2026-10-29).** For a PDF pair, at most 50 paired pages whose text changed (decision 132(b)) are drawn again at 150 dpi and compared as pictures. The rest are listed as "changed, not drawn", with one plain note. Why: a 300-page pair with every page changed would take about 4 to 6 minutes: fingerprints about 25 s in the worker, 150 dpi redraws 2 x 22.6 s, and the picture comparisons 0.5 to 0.9 s per page (measured in Node).
- **142. One render per page (Part C0, 2026-10-31).** Changes decision 132: the images of a page come from its drawing, not from `page.getOperatorList`. A page is drawn once at 72 dpi with the render option `recordImages`, and its images (decoded pixels, position, size) are read from `page.imageCoordinates` and `page.objs`. pdf.js's own `getOperatorList` plus `render` decodes every image twice (the two use different cache keys: `getOperatorList` adds the `OPLIST` rendering-intent flag), which is why the Part B2 scan numbers were about twice too slow. If a page's drawn image boxes do not match the images found in `page.objs` (an image shared across pages, an inline image, an image mask, anything unexpected), that page falls back to the slow path (`getOperatorList`, then `render`), which is always correct. A page with more than one image takes the slow path too (Part C1): the drawn boxes come in drawing order and `page.objs` in the order pdf.js resolved the images, so they cannot be matched one to one. An image's place is its box on the 72 dpi drawing, in points from the top left; on the slow path it is the same recorded box when every drawn image recorded one, otherwise the image's matrix on the page. The flow relies on pdf.js's internal image id prefixes (`img_` and `mask_`), which are not public API, so `pdfjs-dist` is pinned to the exact installed version (no caret), and a test fails if the assumption breaks. Old and new are always read with the same decoder path and the same options; a test checks it. Browser-decoded and pdf.js-decoded pixels differ slightly (a colour JPEG: 6.6% of values, by up to 4 levels), so a hash is only compared with one made in the same run (decision 132). Measured, 100 pages of each synthetic scan, against the operator list plus render: grey JPEG 44.0 to 20.4 s, A4 grey 86.8 to 42.8 s, A4 colour 65.2 to 38.5 s, 1-bit CCITT 23.2 to 12.6 s; the same image hashes and the same thumbnail on every page checked, the fallback used on pages 2 to 5 of the mixed test file (an image shared by pages 1 to 3, which pdf.js keeps for the whole document from the second page that uses it, an inline image, an image mask) and on no scan page.
- **143. Image hash (Part C0, 2026-10-31).** Decoded pixels are hashed with a fast 64-bit non-cryptographic hash instead of SHA-256 (about 18% faster over the whole read). The trade-off, plainly: a pair of images crafted on purpose could give the same hash, and the change between them would be hidden; an accidental clash is about 1 in 10^19. Old and new hashes are always made in the same run by the same renderer. Two other ideas were rejected. Hashing a reduced copy (a 256 x 256 box average) misses lossless changes: on a 1-bit CCITT page, two pixel columns swapped inside one cell and one black pixel moved by 1 px were both missed at 256, 128 and 64. Skipping the render for pages that are only one image is rejected: its thumbnail, made from the decoded image, does not equal the one from the drawn page (31 to 41% of the 1,024 cells differ, by up to 20 grey levels), so the two kinds of page could not be compared.
- **144. Pages are read by several workers (Part C0, 2026-10-31).** The pages of a pair are read by several workers: 4 by default, or fewer if `navigator.hardwareConcurrency` is lower, and 2 when the images are large (colour or big scans), to hold the renderer's memory down. Large means a decoded image of 16 MB or more on the first, middle or last page of either file (`LARGE_IMAGE_BYTES`); those pages are read first and not read again (Part C2). The page reading takes the files as Blobs (the Files the user chose): each page worker reads its own bytes and hands them to pdf.js without a copy, the comparison worker holds no file during page reading, and a worker closes a file before it opens the other one (Part C2). Measured in Part C2 (2026-11-02, the same machine and browser, the files given as disk-backed Files): a colour scan pair with 2 workers peaked at 838, 885 and 905 MB (3 runs; the page 4 MB, the comparison worker 3 MB, each page worker 120 to 134 MB of V8 heap and buffers), taking 97 to 116 s with the machine loaded (load average 1.6 to 3.2, swap 311 to 734 MB); the grey scan pair with 4 workers peaked at 656 MB. Before Part C2, the same colour pair with 2 workers peaked at 1048 to 1106 MB, the files held also by the page and the comparison worker. Measured in Part C0, 300-page pairs, time in the workers (median of 3): a colour scan pair with 4 workers 53 s at a renderer peak of 1.26 GB, with 2 workers 61 s at 917 MB; a grey scan pair with 4 workers 49 s at 731 MB. Measured on the real app (2026-11-05, Chromium on Linux, the security policy sent as a header, 2 workers, the colour scan pair, 3 runs): renderer peak 1008, 991 and 993 MiB, from a base of 204 MiB (the page keeps the file bytes it read when the files were chosen, about 84 MB, plus about 20 MB of app); the same harness on the test page gave 889 MiB (base 101 MiB). Figures called MB in these docs are MiB (1,048,576 bytes), read from `/proc` VmRSS. `isOffscreenCanvasSupported` stays false: true made 1-bit scans 3.3 times slower and doubled the memory, and pdf.js applies it to the whole document.
- **145. Time promise for big PDFs (Part C0, 2026-10-31).** A 300-page text PDF pair: about 25 s. A 300-page scan pair: reading the pages took 60 to 80 s (median 67 s) for the grey scan pair with 4 workers in Part C2 (2026-11-02, 3 interleaved runs, peak 665 to 675 MB; Part C0's own flow took 63 to 86 s, median 67 s, in the same session), 126 to 181 s with 1 worker (peak 285 to 289 MB), and 56 to 116 s for the colour scan pair with 2 workers, depending on machine load (peak 838 to 905 MB with the files passed as Blobs); a 300-page text pair against itself took 21 to 29 s with 1 worker and 12 to 19 s with 4; with the 150 dpi redraws and the picture compares, the worst case (every page changed, up to the cap of decision 141) is about 2 to 3 minutes. **The 2 to 3 minute figure is an estimate, not measured;** it is replaced by a measurement after Part E. Long runs show progress ("Reading page 120 of 300") with a Cancel button, and the page-level results (Page added, Page removed, Page moved) are shown before the picture compares finish.
- **146. PDF images on paired pages (Part D, 2026-11-05).** Builds decision 135 for PDF. For each pair of pages (decision 133, a moved page too), the images of the two fingerprints (decision 132: each image's drawn box on the 72 dpi page, decisions 135 and 142, and the fast hash of its decoded pixels, decision 143) are matched in four steps (`compare/pageImages.ts`): (1) the same hash at the same place is the same image, no card; (2) the same hash elsewhere, nearest first, is one Image resized when the width or height differs, else one Image moved (old and new page linked, locked decision 1), and never also Image changed; (3) an old and a new image left over whose boxes overlap, the largest overlap first, are a suspect: both pages are drawn again at 150 dpi (decision 132), each image's own box is cut out of its page, and the two cut-outs are compared by the picture comparison as it is (Stage 5, default sensitivity, or the one in the options); any area makes one Image changed, however many areas there are; no area means the same picture (a re-encoded image), so Image resized or Image moved if its box changed, else no card; (4) images still left over are Image removed (located at the old page) and Image added. Every card is located "Page N" (the new page, except Image removed), content type Image, Major. Image cards are listed among the story's cards by page. **Place tolerance: 2 pt** (`POSITION_TOLERANCE_PT`): two boxes are the same place when x, y, width and height each differ by at most 2 pt. Why above 1 pt: Chromium and Node 24+ give pdf.js's recorded image corners as Float16 and Node 22 as Float32; on A4 and US Letter pages the same box then differs by up to 0.3 pt in place and 0.4 pt in size (measured on 20,000 random boxes); a test rounds the corners both ways and gets the same answer for boxes moved by 0 to 0.7 pt (no change), 50 and 100 pt (moved) and scaled by 150% (resized). **Pages without text are left out** (owner decision, 2026-11-05): when either page of a pair has no text outside its header and footer bands, its images give no card, because such a page may be a scan, which the notice of decision 83 already says is not compared yet (Stage 7). **No cap** (owner decision, 2026-11-05): only pages with a suspect are drawn again, and decision 141's cap of 50 stays for Part E's redraws of text-changed pages. Pages are drawn in the comparison worker after the page workers have finished, one pair at a time; the pdf.js documents are opened only when a page has a suspect, and closed before the result. Answer key: `pdf-06` (6 areas inside the chart, one Image changed), `pdf-16` to `pdf-19` and `pdf-22` added and scored, all five written by the answer-key generator's own PDF writer (`build_pdf` in `tools/answer-key/generate.py`, pictures encoded by Pillow), none by third-party PDF software (owner decision, 2026-11-05); `pdf-19` (the chart's JPEG at quality 88, decoded and encoded again at quality 90) gives 0 areas, so no card. Known limits: (a) a lossless picture of flat graphics re-encoded as JPEG gives false areas (the bar chart stored losslessly against JPEG quality 90: 17 one-pixel seams along the bar edges at the default sensitivity), so one false Image changed; the same weakness as Stage 5's flat-graphics recompression (ROADMAP Stage 10); (b) a picture-only page (no text) gets no image cards until Stage 7; (c) a re-encoded picture moved to a place where its boxes no longer overlap is Image removed plus Image added, because only identical hashes are matched apart; (d) a real move or resize of 2 pt or less (in x, y, width or height) is not reported, by design of the tolerance; on pages over about 2,000 pt on a side, Float16 rounding can approach the tolerance; (e) an image drawn under or over text is cut out with that text, so a text edit on top of a picture can also give Image changed; (f) the 2-pt place is in the page's drawn coordinates: a page whose rotation changed moves every image (decision 70); (g) every redrawn suspect page costs two 150 dpi drawings and one picture comparison of the cut-outs (Node 22, 5 runs, median: `pdf-06` 933 ms, `pdf-22` 366 ms, `pdf-19` 106 ms; pairs with no suspect 0 ms); (h) worst case with no cap, **measured in Node only** (2026-11-05, Node 22, one machine): 300 text pages each with the answer key's chart (400 x 250 px drawn 300 x 187.5 pt), every chart re-encoded (JPEG quality 88 to 90): page reading 18.6 s, then the Part D step 42.0, 55.0 and 58.1 s over 3 runs (600 redraws, 0 cards). Not measured in Chromium; with Chromium's 150 dpi drawing about 2.3 times Node's (decision 131's figures), an **estimate** of about 1.5 to 2.5 minutes in all for that pair, inside decision 145's "about 2 to 3 minutes". Larger pictures cost more: 300 pages each with a full-page picture would mean cut-outs of about 2.2 MP, at 0.5 to 0.9 s per comparison (decision 141's figure), so about 2.5 to 4.5 minutes for the Part D step alone, an **estimate** that would break decision 145's figure; and decision 145 counts Part E's capped redraws on top. Pages without text (scans) are never redrawn, so scan pairs are not affected; (i) **open gap:** decision 145 says the page-level cards (Page added, Page removed, Page moved) are shown before the picture compares finish; this is not built: the whole result, image cards included, arrives at once. Proposed for Part E, which adds the remaining picture compares and measures their time (to be confirmed by the owner). Cost on the 300-page colour scan pair (C300): none; its pages have no text, so the files are not opened again (measured in Node: the Part D step took 0.05 to 0.74 ms over 5 runs, no drawing, no memory change).
