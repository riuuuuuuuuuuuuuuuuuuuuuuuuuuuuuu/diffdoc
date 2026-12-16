# @diffdoc/engine

The comparison engine. It never imports anything from `apps/web`. The web app
only sees the shared language and the change cards this package produces.

| Folder | Desk | What goes here |
| --- | --- | --- |
| `src/intake/` | Front desk | Real file type from the bytes, pairing rules (locked decision 6), size limits (section 7). Page and megapixel limits are checked by the readers that open the files |
| `src/model/` | Shared language | Done in Stage 2. See below |
| `src/readers/<format>/` | Translators | One reader per format: `txt` (Stage 3), `md` (Stage 4), `docx` and `pdf` (Stage 4); `code` (Stage 12: the line reader of the Text & Code family); `odt`, `rtf` and `doc` (Stage 13, SPEC decision 208), which give the Word reader's document model; `png`, `jpg`, `webp` (Stage 5), sharing `raster/` for header sizes, orientation, colour and reduction; `svg` (Stage 6 Part I: the cleaner and the reader; Part J: the comparison of the insides of the file, `compare/svg.ts`; Part K1: `draw.node.ts`, the Node drawing the answer key uses). The XML rules every XML file follows are in `src/readers/xml.ts`, shared by Word, ODT and SVG |
| `src/compare/` | Comparers | `text.ts`: paragraphs, headings and list items lined up, moves, word diffs, style and formatting changes. `properties.ts`: document properties. `svg.ts`: the elements of two SVG files lined up, and the cards of SPEC 3.9. `svgPictures.ts`: the drawing of an SVG (the size decision 8 sets) and the areas of two drawings. `tables.ts`: the rows of two tables. `headers.ts`: headers and footers, apart from the body. `docImages.ts`: the pictures in Word, ODT, RTF and DOC files; `sectionLayout.ts`: their sections' orientation and size. `pages.ts`, `pageImages.ts` and `pageLayout.ts`: the pages of two PDFs paired, their pictures and their layout. `picture.ts`: what a picture file says about itself. `image.ts`, on `pictures/`: the pixels of two pictures, as numbered areas and moves. `repeated.ts`: the group of a repeated replacement |
| `src/compare.ts` | | `compareFiles`: front desk, reader, comparer, start to finish |
| `src/worker/` | | Runs `compareFiles` in a Web Worker with progress and cancel (`ComparisonWorker`) |

Adding a format means adding one folder under `src/readers/`. Nothing else changes.

## The shared language (`src/model/`)

| File | SPEC | What it holds |
| --- | --- | --- |
| `catalogue.ts` | 2, 3 | Every label, its change type, allowed content types and location forms |
| `change.ts` | 4 | `ChangeCard`: one union member per label, so a wrong label, type, content type or location kind, a missing location or a move without its old position does not compile |
| `location.ts` | 5 | Location forms and `formatLocation`, which writes them exactly as section 5 does |
| `document.ts` | ROADMAP | `DocumentModel`: the story as ordered blocks, headers and footers apart, pages |
| `picture.ts` | 3.8, 3.9 | `ImageModel` and `SvgModel` |
| `file.ts` | 3.11 | Formats, file details, boxes, raster pixels |
| `result.ts` | 3.9, 4, RES-1 | `ComparisonOutcome`, `summarize`, the summary line |
| `messages.ts` | 8 | Every user message, word for word |
| `limits.ts` | 7 | Every limit, in one place |

`change.type-test.ts` holds cards that must and must not compile; `npm run
typecheck` enforces both.

## Reader libraries (chosen in Stage 2, installed when their stage starts)

All are bundled and served from our own site; none is loaded from a CDN (PRV-2).

| Format | Library | Why |
| --- | --- | --- |
| TXT | none | `TextDecoder` is enough |
| MD | `mdast-util-from-markdown` (CommonMark, installed in Stage 4) | Gives a syntax tree with line positions, needed for "Line 12" locations and Style/Formatting changes. GFM is not used: tables and strikethrough stay plain text (SPEC Stage 4 decision 28). The web build aliases `decode-named-character-reference` to its non-DOM version, because the worker has no DOM |
| DOCX | `fflate` (synchronous streaming `Inflate` only) + `saxes` (streaming XML, no DOM), installed in Stage 4, reading WordprocessingML directly (`docs/STAGE4_PLAN.md`) | mammoth drops headers, footers and most formatting (DOC-4, DOC-8). fflate reports each entry's unpacked size before inflating, which is how the zip-bomb pair is refused |
| ODT | none of its own: `fflate` and `saxes`, through the Word reader's package reader and XML parser (Stage 13) | The same zip and XML limits as a Word file; a script part, a macro module and an embedded object's own document are never unpacked (SPEC decision 208 (b)) |
| RTF | none: our own byte lexer and one walk over the groups (Stage 13) | `\object`, `\objdata` and a field's code are skipped, and a picture's bytes are never text (SPEC decision 208 (b)) |
| DOC | `cfb` 1.2.2, pinned exactly (installed in Stage 13) | Opens the container only; the reader on top of it is our own. Our own check (`src/intake/cfb.ts`) runs on the raw bytes before `cfb` is given them (SPEC decision 208 (b)) |
| Text & Code (the line reader) | none: our own reader, one block per line, on the TXT reader's decoding (Stage 12) | Nothing in the family is ever run (SPEC decision 206) |
| PDF | `pdfjs-dist` | Text with positions and fonts for reading order (DOC-10), page rendering for Stage 6, runs in a worker |
| OCR | `tesseract.js` with English data, worker and wasm core served from our site | English, word boxes and confidence (OCR-2); language is a setting (locked decision 4) |
| PNG | `fast-png` (bundled, installed in Stage 5) | Same pixels in every browser and in Node tests, no canvas size limit, 16-bit, palette and `iCCP`; plain JS, so no WebAssembly (the CSP allows none). Changed in Stage 5 (SPEC Stage 5 decision 89): the Stage 2 choice was the browser decoder for all three formats |
| JPG | the browser's decoder, the same path as WEBP (`src/readers/raster/browser.ts`). `jpeg-js` is not used and not installed (SPEC Stage 5 decision 89) | Speed: `jpeg-js` took 2.6 s for one 12 MP file, against a budget of 1.5 s for both. CMYK: the browser converts a CMYK JPEG, so we do not need our own conversion. One self-test: JPEG and WebP share the once-per-worker check, run just before the first JPEG or WebP is decoded, so a browser that alters picture data is caught once for both |
| WEBP | the browser's decoder: `ImageDecoder` when it gives an RGB frame, else `createImageBitmap` with canvas readback in strips, always asked for stored values (no orientation, no colour conversion, no premultiplied alpha). A self-test, run once per worker just before the first JPEG or WebP is decoded, stops JPEG and WebP comparison in a browser that alters picture data. `sharp` stands in for it in Node tests only (devDependency) | No maintained pure-JS WebP decoder exists |
| PNG, JPG, WEBP metadata | Our own small parsers in `src/readers/raster/facts.ts` (23 tests). `exifr` was tested in Stage 5 Part B2 and not used | EXIF, XMP, JFIF, PNG `pHYs` and PNG text keys, for the metadata fields of SPEC decision 93 and the DPI. `exifr`'s lite build (45 KB) opens no PNG, its full build (75.5 KB) cannot read PNG text keys, and neither opens WebP. Orientation, size and colour profile are read by our own parsers in `src/readers/raster/` |
| SVG | none: our own allow-list over our own XML parser (`saxes`, already installed for Word), in the comparison worker; drawn by the page from a blob URL in an `<img>`. `sharp` draws it in Node, for the answer key only (devDependency), the way `sharp` stands in for the browser's picture decoders | SVG-1 cleaning before anything else. `dompurify` and `DOMParser` are **not** used: neither runs in a Web Worker (SPEC Stage 6 decision 137). The drawing is the browser's, so Node's is not the same picture: the answer key checks the areas by box overlap, never by exact pixels (decision 153) |
| Word-level diff | `diff` (jsdiff) | Word diffs for Text changed (Stage 3) |
