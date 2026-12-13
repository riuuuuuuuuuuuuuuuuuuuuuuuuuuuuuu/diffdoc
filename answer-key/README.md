# Answer key

The 283 file pairs of the answer key: 153 find-it, 45 leave-alone and
85 safety. **79 of them trace to a row of SPEC.md section 10** (77 by their
`specRow` field, 2 named in parentheses inside a row); the other 204 were added
later, in Stages 4 to 10, Part R, Stage 10 Part F, Stage 12 Parts I and J and
Stage 13 Part H, and are in no section 10 row. The 49 of
Stage 1, plus `unsafe-06-docx-password`,
`docx-09-properties`, `docx-10-properties-ignored`, `unsafe-07-docx-pages`,
`pdf-real-01` and `pdf-real-02`, added in Stage 4, `img-14-resolution-changed`,
`unsafe-08-pixel-bomb` and `unsafe-09-damaged-image`, added in Stage 5 Part B2,
`img-13`, `img-15` to `img-23` and `img-25-thin-line-added`, added in
Stage 5 Part C, `img-24-cropped`, added in Stage 5 Part D, `img-real-01` and `img-real-02`, added in
Stage 5 Part E, and `img-26-upscaled-soft`, `img-27-resized-with-edit` and
`img-28-downscaled-soft`, added with SPEC decision 124 (pictures of different
sizes and sharpness, built from the same two photos), and `pdf-12-page-removed`,
`pdf-13-two-pages-swapped`, `pdf-14-resaved-same`, `pdf-15-blank-page-added`,
`pdf-21-page-numbers-insert` and `pdf-23-edited-page-in-run`, added in Stage 6
Part C2 (`docs/STAGE6_PLAN.md` section 5), and `pdf-24-slides-edit-and-insert` and
`pdf-25-slides-edit-next-to-insert`, added in Part C2 T2 and scored from Part C2
T3 (SPEC decision 76, owner decision 2026-11-05: never joined across a change of
font size or before a list marker), and `pdf-16-image-added`, `pdf-17-image-moved`,
`pdf-18-image-resized`, `pdf-19-image-recompressed` and `pdf-22-small-logo-swapped`, added in
Stage 6 Part D (SPEC decision 146), and `pdf-20-page-size-changed`, added in Stage 6 Part E
(SPEC decision 147), and `docx-11-image-added`, `docx-12-image-removed`,
`docx-13-image-same-bytes-new-name` and `docx-14-image-resized`, added in Stage 6
Part G (SPEC decision 149), and `docx-15-orientation`, `docx-16-page-size`,
`docx-17-layout-reordered` and `docx-18-layout-invalid`, added in Stage 6 Part H
(SPEC decision 150), `docx-19-page-size-not-set`, added in the Part H
follow-up, and `unsafe-10-svg-external-reference`, `unsafe-11-svg-entity-bomb`,
`unsafe-12-svg-huge-canvas` and `unsafe-13-svg-foreign-object`, added in
Stage 6 Part I (SPEC decision 151), and `svg-06-reformatted` and
`svg-07-style-vs-attribute`, added in Stage 6 Part J (SPEC decision 152).
`img-29-real-street`, `img-30-real-room`, `img-31-real-table`,
`img-32-real-landscape`, `img-33-real-sign` and `img-34-real-market`, added in
Part R (six real photographs with spot-the-difference edits).
`text-06-paragraph-moved-and-edited` and `svg-08-moved-and-changed`, added in
the audit fix of 2026-11-10: a paragraph that moves and is edited, and an SVG
element that moves and changes; both hold two cards in one group, so the change
list shows one line with a count (SPEC section 4).
`pdf-26-mixed-page`, `pdf-27-low-confidence`, `pdf-29-scanned-page-turned`,
`pdf-30-scanned-pages-added`, `pdf-31-scanned-noise-only` and
`pdf-32-scan-with-text-layer`, added in Stage 7 Part C, step C3
(`docs/STAGE7_PLAN.md` section 5): six new scanned pairs, made by the
generator's own `scan_page` (skew, blur, speckles), the same style as
`pdf-09`. Two of them were made honest again in step C3b: `pdf-27` (the
changed word is now read below the cut-off) and `pdf-30` (every page in both
files is now its own scan, like a real rescan).
`pdf-28-too-many-scanned-pages` (51 scanned pages, the refusal), added in
Stage 7 Part F (`docs/STAGE7_PLAN.md` section 5): the file is refused before
any page is read, with the wording the owner approved.
`text-07-hundred-changes`, `text-08-repeated-swap`, `text-09-punctuation-only`,
`text-10-spacing-and-real-edit`, `text-11-lookalike-swaps`,
`text-12-capitals-and-real-edit`, `text-13-punctuation-between-digits`,
`md-04-formatting-only`, `docx-20-repeated-swap`, `docx-21-formatting-only`,
`pdf-33-repeated-swap` and `img-35-noise-and-small-edit`, added in Stage 8
Part B (`docs/STAGE8_PLAN.md` section 5): a file of 100 changes, the
repeated-replacement group ("Q4" to "Q1" in TXT, Word and PDF, and look-alike
swaps that are not in it), the ignore switches each with a real change that
must still be found or a leave-alone pair, and a real photo saved again with
one small edit. They are the first pairs to use `group` and the option
`ignoreFormatting`. Their `expected.json` files are written from the edit the
generator makes, never from what the engine gives. They waited in `FOR_LATER`
(`scripts/eval.mjs`) until Stage 8 Part C built what they need and scored them:
Part C1 built the repeated-replacement group (five pairs) and Part C2 built
the switches (the other seven).
`unsafe-10-svg-external-reference` and `unsafe-12-svg-huge-canvas` are scored
in Stage 6 Part K1 (SPEC decision 153), when the SVG is drawn. Every SVG pair is
scored, and no `expected.json` changed in Stage 6 Part K2 (SPEC decision 154),
when SVG came to the site: the source answer is the count, and the picture
areas are a view onto it, so the answer key is the same before and after.
`txt-14-prose-paragraph-split`, `txt-15-crlf-vs-lf`, `md-09-prompt-file-edited`,
`md-10-readme-same-content`, `code-01-js-word-changed`,
`code-02-py-indent-changed`, `code-03-line-added`, `code-04-line-removed`,
`code-05-function-moved`, `code-06-tab-vs-spaces`, `web-01-css-rule-changed`,
`web-02-html-tag-changed`, `web-03-xml-attribute-changed`,
`web-04-html-words-only`, `data-01-json-value-changed`,
`data-02-yaml-value-changed`, `data-03-toml-value-changed`,
`data-04-package-json-same`, `shell-01-sh-line-changed`,
`shell-02-dockerfile-line-changed`, `shell-03-makefile-same`, `mix-01-txt-vs-py`,
`mix-02-md-vs-txt`, `mix-03-json-vs-txt` and `mix-04-py-vs-js`, added in Stage 12
Part I (`docs/STAGE12_PLAN.md` section 11): the Text & Code family. **25 pairs**
(18 find-it and 7 leave-alone); the five safety pairs of section 11
(`unsafe-41` to `unsafe-45`) are Stage 12 Part J. Four of them are built and
scored in that part: `unsafe-41-binary-named-py` (a binary file named `.py`:
refused as damaged, never decoded as text), `unsafe-43-deep-json` and
`unsafe-44-deep-xml` (a JSON and an XML file nested 10,000 levels deep, read
like any other file, because the line reader has no recursion) and
`unsafe-45-script-file` (a harmless script: the only thing it would do if it
were ever run is create one marker file, and the test
`scripts/safety-marker.test.mjs` proves the marker file does not exist after the
comparison). The fifth, `unsafe-42-huge-single-line`, is measured only
(`review-shots/s12-j.md`): its expected answer is the owner's decision. The
pairs of the code family
are read by the **line reader**, so their cards are "Line added", "Line removed", "Line
changed" and "Line moved" (the owner's answers of 2026-11-24, question 12.3, and of
2026-11-26, question 12.11), and a **mixed pair** (a `.txt` against a `.py`, a `.md`
against a `.txt`, a `.json` against a `.txt`) is read by the line reader on both
sides, because the two files would use different readers (the owner's answer of
2026-11-24, question 12.1). Their `expected.json` files are written from the edit
the generator makes and from the plan's rules, never from what the engine gives.
`odt-01` to `odt-18`, `rtf-01` to `rtf-14`, `doc-01` to `doc-14`,
`unsafe-46` to `unsafe-61` and `misnamed-01` to `misnamed-25` were added in
Stage 13 Part H (`docs/STAGE13_PLAN.md` section 9 and Part H; the owner's answers
13.9, 13.16 and 13.17): the answer key of ODT, RTF and DOC, **87 pairs**
(37 find-it, 13 leave-alone and 37 safety). The ODT files are zips of XML parts
written by the generator, the RTF files are text, and **the DOC files are
Compound File containers whose header, FAT, directory and mini FAT the generator
writes itself, byte by byte** (13.17), so the files the DOC reader is checked on
are independent of `cfb`; the hostile shapes (a FAT that cycles, a directory over
`LIMITS.cfbEntries`, a container with no `WordDocument`) can only be made that
way. The generator's writers mirror the readers' own test fixtures, and
`review-shots/s13-h/` holds the byte-for-byte comparison of the two. The
**25 misnamed pairs** hold the bytes of the engine's own misnamed matrix
(`packages/engine/src/intake/misnamedFiles.fixture.ts`) on both sides and must
answer exactly as `packages/engine/src/intake/misnamedFiles.test.ts` says, which
`npm run eval` checks line for line against the lines read out of that test. The
`unsafe-55-rtf-huge-bin` pair (Stage 13 Part H, rebuilt in its round 2) holds an
RTF with a `\binN` group of 1,000,000 bytes, NUL bytes with the bytes of a word
that is also real text, and one real text change outside the `\bin`; it is read
under every limit and expects that one text change only. Both files are about
1 MB and are stored in the repository. The four "real producer"
pairs of the plan's section 9 (`real-01` to `real-04`) are not in the key: the
machine this part was built on has no LibreOffice (`soffice --version` prints
"command not found"), so no file of an office program was available to compare.
`npm run eval` runs them all and reports missed changes and
false alarms (SPEC section 11).

- `index.json` lists every pair.
- `scored.json` lists the pairs `npm run eval` must score: 279 of the 283 (2026-12-13; the
  12 Stage 8 pairs are scored since Part C2, the switches are built, the
  27 hostile pairs of Stage 10 Part C are scored since Part C1, the
  four pairs of the labels at Low are scored since Stage 10 Part F, the
  25 Text & Code pairs of Stage 12 Part I are scored since that part, the
  four safety pairs of Stage 12 Part J are scored since that part, the
  87 pairs of ODT, RTF and DOC are scored since Stage 13 Part H, and
  `pdf-31`, `img-22` and the two slow Markdown pairs are below). It only grows; the
  eval fails if a listed pair stops being scored, or a newly scored pair is
  not added to it.
- The scanned pairs of Stage 7 are **scored** (Stage 7 Parts C and D, 2026-11-13):
  `pdf-09-scanned-text-edited`, `pdf-10-scanned-unchanged`,
  `pdf-11-scanned-vs-digital`, `pdf-26-mixed-page` (a page with digital text and
  a scanned picture), `pdf-27-low-confidence`, `pdf-29-scanned-page-turned`,
  `pdf-30-scanned-pages-added`, `pdf-32-scan-with-text-layer` (a scan that
  already has a hidden text layer) and `pdf-28-too-many-scanned-pages` (the
  refusal of a file with 51 scanned pages). They pass with 0 missed changes and
  0 false alarms. Their `expected.json` files did not change, except
  `pdf-27`'s (it carries **both** markers, "Read from a scan" and "Unsure",
  changed in Stage 7 Part C, step C3b: the changed word lies under a blot on
  the paper, so the reader is not sure of it; the real engine reads it with 48
  per cent confidence on the old side and 59 on the new one, both under the 70
  per cent cut-off).
- **One scanned pair is not scored:** `pdf-31-scanned-noise-only` (the same
  text scanned twice with heavier noise than `pdf-10`). With the decided rules
  it gives **one** card, marked "Unsure", for the four words the new side did
  not read. The owner has accepted that card as the right answer, so the pair
  stays out of `scored.json` until the key says so.
- `scored-slow.json` lists pairs too slow for every commit (`img-22`, two
  50 MP pictures, about 30 s, and `md-06-too-complex-links` and
  `md-07-too-complex-nesting`, the two Markdown files whose reading waits for the 60 seconds
  of SPEC decision 188). `npm run eval` leaves them out and
  `npm run eval:slow` scores only them; it must pass before a part is signed
  off. Same rule: the list only grows.
- `pairs/<id>/` holds `old.*`, `new.*` and `expected.json`.
- All files are generated by `tools/answer-key/generate.py`. Change the
  generator, not the files, then run it again. Output is deterministic.
  `pdf-real-01` (ReportLab) and `pdf-real-02` (LibreOffice Writer) were made by
  other programs; the generator copies their PDFs unchanged from
  `tools/answer-key/real/<id>/`. `img-real-01` and `img-real-02` start from
  two real CC0 photos from Wikimedia Commons (below), copied unchanged; the
  generator only re-saves them (Pillow, quality 90, camera data kept) and, for
  `img-real-02`, pastes one 360 x 240 patch over the picture. Each takes about
  9 to 10 s in `npm run eval`, just under the 10 s that would move it to
  `scored-slow.json`.
- `CREDITS.md` says where every photograph came from: the author, the licence,
  the file page on Wikimedia Commons and the SHA-1 of the file.
- `img-29-real-street` to `img-34-real-market` start from six real CC0
  photographs from Wikimedia Commons, copied unchanged from
  `tools/answer-key/real/<id>/photo.jpg` (see `CREDITS.md`). The generator
  makes the edits on the pictures: a recoloured object, a removed object, a
  copied object, text taken off a sign, three edits in one picture and one
  picture saved again with nothing changed. The labels in the `expected.json`
  files follow the plain-region rule of SPEC 3.8 (decision 117), so an edit on a
  textured surface reads as Area changed, not Area added.
- `img-36-real-group-retouch` to `img-39-real-clear-sky` are the four pairs of
  Stage 10 Part F: the labels of small picture areas at Low (SPEC decision
  194). They start from three real photographs from Wikimedia Commons (the
  group photo, the waterfall and the 1906 map of the real-world tests of
  October 2026) and from the same boathouse photograph as
  `img-32-real-landscape`; the sources, the authors, the licences and the
  SHA-1s are in `CREDITS.md`. The generator makes the edits in code: a box of
  the group photo is smoothed, a box of the waterfall is filled with the
  texture beside it, a red road is drawn on the map and a dark patch is pasted
  over the sky. All four are **scored at Low** (`"options": {"sensitivity":
  0.5}`): the first three expect **Area changed** (their boxes are at most 2%
  of the picture, so the label comes from the comparison at the default
  sensitivity) and the last expects **Area added** (its box is 6.1% of the
  picture, so the plain-region rule decides it, as it is right over clear sky).
- One file is not stored: `unsafe-05-over-every-limit/new.pdf` (53 MB).
  `scripts/build-oversized-pdf.mjs` builds it on demand, `npm run eval` runs
  that first, and git ignores it. Its `files.new` entry has `"bytes": null`
  and a `builtBy` path. `unsafe-55-rtf-huge-bin` (Stage 13 Part H) is stored:
  its round 2 holds a `\binN` group of 1,000,000 bytes, so each file is about
  1 MB and needs no builder.

Pair kinds:

- `find-it`: DiffDoc must report exactly the listed changes.
- `leave-alone`: the right answer is **no changes at all**. These catch
  false alarms. `changes` is always `[]`.
- `safety`: broken, disguised or harmful files. Checks the outcome and
  message, and that the page never crashes.

## Real photos (Stage 5 Part E)

All three are public domain by CC0 (the file page carries the `Cc-zero`
template). The original full-size file was downloaded on 2026-10-23 and its
SHA-1 matches the one Commons lists. None has GPS data or a recognisable face.

| Photo | File page | Author | Licence | SHA-1 | In the repo |
| --- | --- | --- | --- | --- | --- |
| `img-real-01` | https://commons.wikimedia.org/wiki/File:Mountain_landscape_near_Los_Silos,_Tenerife,_Canary_Islands,_Spain_01.jpg | Novoklimov (own work; Samsung Galaxy A56 5G, 4000 x 2252) | CC0 1.0 | `eb0336441892e238fbe443a515ff5c6671357363` | `tools/answer-key/real/img-real-01/photo.jpg` |
| `img-real-02` | https://commons.wikimedia.org/wiki/File:Alone_in_the_unspoilt_wilderness_(Unsplash).jpg | David Marcu (via Unsplash; Nikon D90, 3506 x 2329) | CC0 1.0 | `d9eeca725f9abb3848cd8dbc25e3fade43213b81` | `tools/answer-key/real/img-real-02/photo.jpg` |
| Photo C, "Marmolada, Italy" | https://commons.wikimedia.org/wiki/File:Marmolada,_Italy.jpg | Marco Bonomo (via Unsplash, https://unsplash.com/photos/Sa7787z58VQ/; 3904 x 2604, no camera data left in the file) | CC0 1.0 | `d557c8ec714758c85a11a65500841762da3af891` | not stored in the repo |

How the default sensitivity (0.1235, SPEC decision 112) was measured: the
three photos were each re-saved at quality 90 by Pillow and by sharp (camera
data kept) and compared with the original, together with the six leave-alone
image pairs (`img-04`, `img-10`, `img-17`, `img-19`, `img-20`, `img-21`). The
lowest cut-off byte from which no area or move card appears was 21 for
`img-04` and 20 for the Nikon photo (the two that set the number), 14 for photo
C and 9 for the phone photo. 1.5 x 21 = 31.5, so 31.5 / 255 = 0.1235. Photo C
is only for measuring.

The `img-real-02` edit: a 360 x 240 patch from the top left of the picture
pasted at x 500, y 1700, over the textured grass in the foreground. A first
edit on the smooth forest slope was read as Area added at the default (its old
pixels count as plain, SPEC decision 117), so the edit was moved to a place
where the old side has texture. The same note is in the pair's `expected.json`.

## Real photos with spot-the-difference edits (Part R)

Six more real photographs, one for each kind of edit the owner asked for: a
street with a taxi, a living room, a kitchen table, a mountain lake, a shop
sign and a market stall. All six are CC0 files from Wikimedia Commons; the
authors, the file pages and the SHA-1s are in `CREDITS.md`.

| Pair | The photograph | The edit | The answer |
| --- | --- | --- | --- |
| `img-29-real-street` | a street in New York | the yellow taxi is recoloured blue | one Area changed |
| `img-30-real-room` | a living room | the yellow cup on the glass table is gone | one Area removed |
| `img-31-real-table` | a kitchen table | a black egg is copied to the bare wood | one Area changed |
| `img-32-real-landscape` | a boathouse on a mountain lake | nothing: the picture is saved again at another quality | no change at all |
| `img-33-real-sign` | a bakery sign in Hong Kong | the red "66" is taken off the yellow sign | one Area removed |
| `img-34-real-market` | a fish stall in Bolton Market | the apron's red stripes turn blue, the MACKEREL card is gone and a RED FISH card appears on the eel | three areas: changed, removed, changed |

The edits are made by the generator, in code, on real objects in the pictures.
Two rules from SPEC 3.8 decide the labels, and the `expected.json` files
follow them rather than the names of the edits:

- An area is **Area removed** when its new side is plain, that is, when at
  least 95% of its pixels match the main colour of the ring around it. The
  removed cup and the removed "66" are filled with that main colour, so they
  read as Area removed. The MACKEREL card is filled with the dark green of the
  net bags behind it, and reads as Area removed too.
- An area is **Area changed** when neither side is plain. The copied egg lies
  on wood that has grain and the copied price card lies on fish, so neither
  old side is plain and both read as Area changed, not Area added (decision
  117). The recoloured taxi and the recoloured apron are Area changed as well.

## expected.json

```json
{
  "id": "text-01-words-edited",
  "category": "Text and Markdown",
  "specRow": "Words edited",
  "tests": "Word-level detection",
  "kind": "find-it",
  "files": { "old": { "name": "old.txt", "bytes": 120 }, "new": { "name": "new.txt", "bytes": 123 } },
  "options": {},
  "outcome": "compare",
  "changes": [
    {
      "type": "Modified",
      "label": "Text changed",
      "contentType": "Text",
      "location": "Line 1",
      "oldValue": "Hello world",
      "newValue": "Hello everyone",
      "wordsRemoved": ["world"],
      "wordsAdded": ["everyone"]
    }
  ],
  "unscored": [],
  "summary": { "total": 1, "added": 0, "removed": 0, "modified": 1 },
  "notes": [],
  "decisions": ["OQ-6"]
}
```

Top-level fields:

| Field | Meaning |
| --- | --- |
| `kind` | `find-it`, `leave-alone` or `safety` |
| `options` | Switches to turn on before comparing: `ignoreSpacing`, `ignoreCapitals`, `ignorePunctuation` (NAV-7), `ignoreFormatting` (optional, new in Stage 8, plan decision 5: Formatting changed cards are not reported; first used by `md-04` and `docx-21`), each `true`, and `sensitivity` (images, a number). Empty means defaults. The eval stops on any other name |
| `outcome` | `compare` (a result is produced) or `refuse` (DiffDoc stops with a message) |
| `file` | For `refuse`: which file causes it, `old` or `new` |
| `message` | For `refuse`: the exact user message from SPEC section 8. MB means 1,000,000 bytes (SPEC section 7) |
| `notices` | Section 8 messages shown alongside a result (for example the scan notice) |
| `changes` | Every change DiffDoc must report. Anything else it reports is a false alarm |
| `pictureAreas` | SVG pairs only: the areas the picture view must draw. A view onto the source edit, never counted in the summary (SPEC 3.9). `[]` means the picture view says the two look identical. The eval checks them like changes: the label, the place on the grid, and the box, which has to **overlap** the expected box (the answer-key rule for areas) |
| `ordered` | `true` when changes must appear in this order (reading order, area numbering) |
| `unscored` | Parts the eval skips, by an approved decision below |
| `summary` | For `compare`: the summary counts with default filters and switches (plus any in `options`). It counts individual changes in `changes`; grouping never changes it (SPEC section 4), and `pictureAreas` never add to it (SPEC 3.9) |
| `mustStrip`, `mustRender`, `detectedType` | Extra safety checks |
| `decisions` | IDs from the decisions list below that affect this pair |

Change fields use SPEC section 4:

| Field | Values |
| --- | --- |
| `type` | `Added`, `Removed`, `Modified` (SPEC section 2) |
| `label` | A label from SPEC section 3, exactly as written |
| `contentType` | `Text`, `Formatting`, `Image`, `Table`, `Page`, `Metadata`, `SVG element` |
| `location` | A SPEC section 5 form: `Line 12`, `Page 4`, `Under "2. Timeline"`, `Header, page 4`, `Header`, `Footer`, `Table 2, row 5`, `Area 3 · top right`, `g#logo › path (2nd)`, `Whole file`. Every change has one |
| `oldLocation`, `newLocation` | Moves only. Both positions, linked (locked decision 1) |
| `oldValue`, `newValue` | What was there and what is there now, where it makes sense |
| `markers` | `"Read from a scan"`, `"Unsure"` (SPEC 3.10) |
| `group` | Optional (Stage 8). Changes sharing a group show as one line (RES-4); display only, each still counts in the summary. The value is a name: the cards that must be one group carry the same name, at least two of them. **A pair with no `group` field is scored exactly as before.** In a pair that names a group, the eval checks (`scoreGroups` in `scripts/eval-score.mjs`) that the cards of one name are one engine group holding no other card, that two names are two groups, and that a card with no `group` is in no group; each broken rule is one miss. First used by `text-08`, `text-11`, `docx-20` and `pdf-33` |
| `runsThroughout` | A repeated header or footer edited the same way on every page: one change, located at the first page (SPEC 3.6) |

Label-specific detail fields: `wordsRemoved`/`wordsAdded` (text), `property`
and `text` (formatting), `oldStyle`/`newStyle` (style), `cells` (table rows),
`box` in pixels `{x, y, w, h}` (areas), `dx`/`dy` in pixels (shift),
`percent` (scale), `degrees` and `direction` (rotation), `attribute` (SVG).

Conventions:

- Locations of removed content point into the old file. Everything else
  points into the new file.
- An area matches when the reported box overlaps the expected box. Area
  numbers follow reading order, top to bottom, then left to right.
- `dx`, `dy`, `percent` and `degrees` must match exactly: DiffDoc reports
  them rounded to a whole pixel, percent and degree (plan 3.8). A shift's
  `direction` is written from the signs of `dx` and `dy`: `right` or `left`,
  then `down` or `up`, joined by "and" (`left and down`); a zero part is left
  out (`right`). A turn's `direction` is `clockwise` or `anticlockwise`.
- `notices` lists messages the result must show; others may be shown too.
- `shape` (in `img-02`) only names the shape for the reader; it is not
  checked.
- Area position words follow the SPEC 3.8 grid: `top left`, `top centre`,
  `top right`, `middle left`, `centre`, `middle right`, `bottom left`,
  `bottom centre`, `bottom right`.
- Table rows count from the top, header row included.
- Inside an SVG file, attribute, style and geometry changes use content type
  `SVG element`; text changes use `Text` (SPEC section 4). Picture-view areas
  use `Image` and area locations.
- A page added or removed is one change; the content on it is not listed
  separately (SPEC 3.5).

## Corrections

**2026-10-11: Word generator escaped run XML.** `w_para` in
`tools/answer-key/generate.py` escaped any string it was given. Three pairs
passed it ready-made run XML as a string, so the Word markup was stored as
visible paragraph text instead of as runs and fields:

- `docx-01-text-edited`: the unchanged "estimates" paragraph read
  `<w:r><w:t ...>All figures ...</w:t></w:r>` on both sides.
- `docx-02-formatting-only`: no red text existed; the new file's paragraph
  was longer markup text, so the correct answer would have been a Text
  changed, not the Formatting changed the pair expects.
- `docx-07-footer-page-numbers`: the footer was markup text with `1` and `3`
  in it, not a PAGE field, so the correct answer would have been a Footer
  changed, not no changes.

`w_para` now takes plain text as a string and runs as a list, and refuses a
string that contains run XML. The six `.docx` files of these three pairs were
regenerated; no other file changed. Checked with python-docx 1.2.0: docx-02's
new file has "estimates" in colour FF0000 and the old file has no colour;
docx-07's footer has real PAGE and NUMPAGES fields, cached as "Page 1 of 3"
(old) and "Page 3 of 3" (new).

The expected answers did not change: every `changes`, `summary`, `notes` and
`decisions` entry is as before. The expected answers were right and the files
did not match them (SPEC section 11). The `files.*.bytes` sizes in those three
`expected.json` files were then updated to the regenerated files' sizes, with
the user's approval: a file size is a fact about the file, not an answer.

**2026-10-11: accidental property difference in pdf-11.** The generator gave
`pdf-11-scanned-vs-digital`'s digital old file the title "DiffDoc answer key"
and its scanned new file "Scanned document". Document properties are compared
(SPEC Stage 4 decision 41), so that accident would have been reported as a
Document property changed the pair does not test. The old file now has the
title "Scanned document" too. Only `pdf-11-scanned-vs-digital/old.pdf` and its
`files.old.bytes` size were regenerated; every other generated file is
byte-identical, and the expected answer did not change. Every other Word and
PDF pair was checked for differences in title, subject, author, keywords,
description and category: none was found in a pair that is compared.
`unsafe-05-over-every-limit` differs (its 53 MB file, built by
`scripts/build-oversized-pdf.mjs`, has no title or author), but it is refused
on size before it is opened, so nothing is compared.

**2026-10-11: new pair `unsafe-06-docx-password`.** A password-protected Word
file (SPEC Stage 4 decision 47). No tool that encrypts Office files was
available to the generator, so `encrypted_word_container` builds the container
by hand: a real Compound File with an agile EncryptionInfo stream and an
EncryptedPackage stream, whose content is seeded random bytes in place of real
ciphertext. The `file` command identifies it as "CDFV2 Encrypted". Every other
generated file is byte-identical; `index.json` lists the new pair.

**2026-10-12: three new Word pairs** (SPEC 3.7, Stage 4 decisions 34, 38, 41, 50).
`docx-09-properties` (title and author differ), `docx-10-properties-ignored`
(only dates, revision and "last modified by" differ: leave alone) and
`unsafe-07-docx-pages` (301 pages from 300 hard breaks, app.xml claiming 5).
`build_docx` gained `author`, `core_extra` and `app_pages`, whose defaults
write exactly what it wrote before: every other generated file is
byte-identical. Checked with python-docx.

**2026-10-16: squared transparency in the shifted pictures.** `shifted()` in
`tools/answer-key/generate.py` pasted the shape layer onto a transparent canvas
with the layer itself as the mask, so each pixel's transparency was multiplied
by itself. The shapes' hard edges were unaffected, but the soft edges of the
"DIFF" text came out lighter in the new file (345 pixels more than 26 levels
apart in `img-05`), so the new picture was not a pure shift of the old one.
`shifted()` now copies the layer exactly, with no mask. Only
`img-05-shifted/new.png` and `img-08-shifted-with-edit/new.png` were
regenerated; every other generated file is byte-identical. Checked with Pillow:
in the overlap, each new file equals its old file moved by the exact shift,
with 0 differing pixels (edges included), apart from `img-08`'s recoloured
circle. In the two `expected.json` files only `files.new.bytes` changed (4626
to 4684, and 4631 to 4704). The expected answers did not change: every
`changes`, `summary`, `notes`, `decisions` and `unscored` entry is as before.
Approved by the user.

## Decisions

Choices the key makes where the spec is silent. IDs keep their numbers;
questions the spec now answers are removed.

Open, waiting for review: none.

Approved by the user:

| ID | Decision | Pairs |
| --- | --- | --- |
| OQ-6 | TXT: words edited, add/remove, moved, spacing, capitals. MD: list reordered, heading to paragraph, bold added | All `text-*` and `md-*` pairs |
| OQ-8 | Footer page numbers: identical documents whose footer PAGE field caches a different number | `docx-07-footer-page-numbers` |
| OQ-14 | SVG shape moved: picture side unscored | `svg-05-shape-moved`, `svg-08-moved-and-changed` |
| OQ-15 | Wrong extension: a PNG named `.pdf` next to a real PDF, so the pairing message | `unsafe-02-wrong-extension` |
| OQ-16 | Text & Code: a line card's location is the line itself: the new line for a change, an addition and a move, and the old line for a removal. Removed content points into the old file | `code-01` to `code-06`, `web-01` to `web-04`, `data-01` to `data-04`, `shell-01` to `shell-03`, `mix-01` to `mix-04` |
| OQ-17 | Text & Code: a mixed pair's two files are read by the reader the pairing rule of 12.1 gives (the line reader for both when the two would use different readers), and each pair's notes name the reader of each side | `mix-01` to `mix-04` |
| OQ-18 | Text & Code: a line card's old and new values are the two lines themselves, and the words it names are the tokens of the text the edit adds or takes away (a word, a single mark, a run of spaces). Where the run holds a mark or a run of spaces, the expected cards leave the word list out, because the spec does not settle where the word diff cuts such a run | `txt-14`, `web-02`, `code-02` |
| OQ-19 | Text & Code: a whole-name pair holds the same whole name in two cases (`Dockerfile` and `dockerfile`, `Makefile` and `makefile`), because the catalogue's whole names ignore upper and lower case (12.8) and the pair's folder holds one file of each name | `shell-02`, `shell-03` |
