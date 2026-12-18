// What the user is told, SPEC.md section 8, word for word. Every limit a
// message names is read from LIMITS when the message is made, so raising a
// limit changes the message with it (locked decision 5).

import { LIMITS } from './limits.ts';

const MB = 1_000_000; // SPEC section 7
const MEGAPIXEL = 1_000_000; // a megapixel is 1,000,000 pixels (SPEC decision 94)

/**
 * The formats every unsupported-format message lists.
 *
 * Stage 12 Part H, the owner's answer of 2026-11-30, 12.20: the sentence names the four kinds
 * of file the site shows ("Documents", "Text & Code", "Images", "Vector") and the three image
 * formats by name. It names only what DiffDoc really compares.
 *
 * Stage 13 Part F, the owner's answer of 2026-12-12, 13.18, word for word: the sentence now names
 * the three formats Part F turns on (ODT, RTF and DOC).
 */
const COMPARES = 'It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.';

/**
 * A size over a limit, in whole MB. When rounding would make it look no bigger
 * than the limit ("2 MB ... up to 2 MB"), one decimal, rounded up: "2.1".
 * SPEC "Stage 3 decisions".
 */
function sizeOverLimit(bytes: number, limitBytes: number): string {
  const whole = Math.round(bytes / MB);
  return whole > limitBytes / MB ? String(whole) : (Math.ceil(bytes / (MB / 10)) / 10).toFixed(1);
}

/**
 * A picture over the ceiling, in megapixels. Rounded the way the size messages round: whole
 * megapixels, and one decimal (rounded up) when the whole number would not show that the
 * picture is over the ceiling.
 */
function megapixelsOverLimit(pixels: number): string {
  const whole = Math.round(pixels / MEGAPIXEL);
  return whole > LIMITS.imageCeilingMegapixels ? String(whole) : (Math.ceil(pixels / (MEGAPIXEL / 10)) / 10).toFixed(1);
}

/**
 * A whole number with a comma every three digits, the way the cell message of the owner's answer
 * 14.25 writes it ("1,200,000"). Written out here so the message is the same in every browser.
 */
function groupedDigits(count: number): string {
  const digits = String(Math.round(count));
  let out = '';
  for (let at = 0; at < digits.length; at++) {
    if (at > 0 && (digits.length - at) % 3 === 0) out += ',';
    out += digits[at];
  }
  return out;
}

/** One group of the Known limits: a heading the user opens, and the lines under it. */
export interface KnownLimitGroup {
  readonly heading: string;
  readonly lines: readonly string[];
}

/**
 * One tool the site loads from its own origin (Stage 11 Part C, SPEC decision 199): what it is
 * called, what it is for, and the licences served beside it.
 */
export interface LoadedTool {
  readonly name: string;
  readonly why: string;
  readonly licences: readonly { readonly label: string; readonly path: string }[];
}

/**
 * The known limits in four groups (Stage 11 Part B, SPEC decision 198).
 *
 * The lines are the ones of decision 195 (d), none lost and none written twice, in the groups of
 * the plan's section 6: the fourteen of the reading of scanned pages and the phone's slow reading
 * (15), the three of the pictures (3), the limits line and the two lines of the sizes (3), and the
 * Word line (1). Every number comes from LIMITS, so raising a limit changes the line with it
 * (locked decision 5).
 */
function knownLimitGroups(): readonly KnownLimitGroup[] {
  return [
    {
      heading: 'Scanned pages',
      lines: [
        // The fourteen of Stage 7 Part F (decision 163), in their order.
        'Scanned pages are read in English only. A page in another language is not read.',
        'A page with both text and a picture is not read. The picture is compared as a picture, and its words are never compared as words.',
        'A PDF page that already has a text layer is not read again, so a scan with a bad text layer stays a bad text layer.',
        'A scan inside a Word file is not read.',
        'Handwriting is not read.',
        'The reading is only as good as the scan: a bad photocopy reads badly, and the changes it makes are marked "Unsure" or left out.',
        'When both sides were read from a scan, a difference made only of letters that look alike (O and 0, l, 1 and I, S and 5, B and 8, a missing or an extra dot or comma) is not reported. A digit against another digit is always reported.',
        'In scanned text, a change of spacing only is not reported.',
        'In scanned text, a paragraph split or joined without any other change is not reported.',
        'A word the reader was not sure of is not a change of its own: the change it makes is marked "Unsure" instead of being a plain addition or removal.',
        'A word that one side read and the other did not is a change, marked "Unsure": the reader may simply have missed it.',
        `A file with more than ${LIMITS.scannedPages} scanned pages is refused, not compared.`,
        'The reading engine and the English model (about 15 MB) are downloaded from our own site the first time a scanned page is read, and the browser keeps them for next time.',
        // Stage 11 Part C (SPEC decision 199): the second sentence said "the page workers take
        // turns with it", which is a thing a user cannot act on and does not know. It says the
        // same thing in plain words: only one scanned page is read at a time.
        // Stage 11 Part G1 (SPEC decision 202): the owner's review of Part C: the line said the
        // same thing twice, so it is ONE sentence now.
        'Scanned pages are read one at a time, so reading is slower than it would be on a server.',
        // Stage 10 Part F2 (SPEC decision 195), (g).
        'Reading a scanned page on a phone is slow, and a scan of many pages can take a long time.',
      ],
    },
    {
      heading: 'Pictures',
      lines: [
        // Stage 10 Part F2 (SPEC decision 195), (a), (b) and (c).
        'A picture that was saved again can show areas that did not really change, for example where text was drawn again or a plain colour was saved in a new way.',
        'A small real change in a picture can be missed. Move the sensitivity slider to find it.',
        'When a picture was moved and is a different sharpness, the result can show many small areas instead of the change.',
      ],
    },
    {
      heading: 'Files and sizes',
      lines: [
        // The one limits line (Stage 11 Part B, decision 198): every limit in one line, the
        // owner's own Markdown sentence kept as its second sentence. Stage 12 Part E4 (the owner's
        // answer of 2026-11-27, decision 12.15): the second sentence now names the code family
        // too, and the code limit (LIMITS.codeBytes) is the number it gives: the Markdown limit
        // and the code limit are the same number (the test says so), so one number is true of
        // both. Stage 12 Part H (the owner's answer of 2026-11-30, 12.18): only two plain TXT
        // files keep the 2 MB (12.35); every other text or code file is held to the code limit (1 MB),
        // and every number still comes from LIMITS. Stage 13 Parts F and G, round 2 (the owner's
        // answer of 2026-12-13, 13.27): the page limit names the three new formats too; every
        // other word of the line is as it was.
        `Files over the limits are not compared: any file up to ${LIMITS.anyFileBytes / MB} MB, a PDF, Word (DOCX or DOC), ODT or RTF file up to ${LIMITS.documentPages} pages, a picture up to ${LIMITS.imageMegapixels} megapixels and an SVG file up to ${LIMITS.svgBytes / MB} MB. Two TXT files are compared up to ${LIMITS.textBytes / MB} MB each; every other text or code file is compared up to ${LIMITS.codeBytes / MB} MB.`,
        // Stage 10 Part F2 (SPEC decision 195), (h): the encoding of a text file. Stage 12 Part
        // H (the owner's answer of 2026-11-30): the line names the code files too, because the
        // line reader reads them with the same decodeText.
        'Text and code files are read as UTF-8; in a file saved in another encoding, some letters may show as \uFFFD.',
        // Stage 10 Part F2 (SPEC decision 195), (i): the file sizes, in the owner's words.
        'Sizes use 1 KB = 1,000 bytes, as macOS, Android and iPhone do. Windows counts 1 KB as 1,024 bytes, so it shows a slightly smaller number for the same file.',
        // Stage 12 Part J, round 4 (the owner's answer of 2026-12-02, 12.36): what a very big result
        // loses, in the owner's words. The window of 12.30 draws only the part near the screen.
        'In a very big result, only the part near the screen is drawn, so the browser\'s own search (Ctrl+F) can\'t find lines further away. Use DiffDoc\'s search box instead.',
      ],
    },
    {
      heading: 'Word',
      lines: [
        // Stage 10 Part F2 (SPEC decision 195), (d): the exact Word page layout, written once, here.
        'DiffDoc does not show where the lines and pages fall in a Word file.',
        // Stage 13 Part F, the owner's answer of 2026-12-12, 13.23, word for word: what the DOC
        // reader leaves out.
        'In a DOC file, list numbers, merged table cells, text boxes, floating objects, embedded objects and macros are not compared.',
        // Stage 13 Part F, 13.23: "If the ODT or RTF reader leaves something out, add a matching
        // line for it, worded the same way". What each reader leaves out is its own file's own
        // list (readers/odt/body.ts: an embedded object's sub-document is never unpacked and
        // office:scripts is never read; readers/rtf/destinations.ts: the text of a list marker
        // and \object are skipped). Notes, comments and text boxes are the notice of 13.22.
        // Both lines were approved by the owner, word for word, on 2026-12-13 (13.29).
        'In an ODT file, embedded objects and macros are not compared.',
        'In an RTF file, list numbers and embedded objects are not compared.',
      ],
    },
  ];
}

export const MESSAGES = {
  /**
   * A very long line is drawn shorter, around its change (Stage 12 Part J, round 3, the owner's
   * answer of 2026-12-01, 12.32). A quiet line above the view.
   */
  lineDrawnShorter: 'This line is very long, so only the part around the change is shown.',
  /** Section 8 shows the 50 MB case; the same wording names the limit that applies (section 7). */
  fileTooLarge: (bytes: number, limitBytes: number) =>
    `This file is ${sizeOverLimit(bytes, limitBytes)} MB. DiffDoc compares files up to ${Math.round(limitBytes / MB)} MB.` as const,
  /**
   * Stage 12 Part H, the owner's answer of 2026-11-30, 12.22: a pasted text over its limit is
   * a text and not a file, so it has its own message. The numbers come from LIMITS and the
   * rounding is the one of fileTooLarge.
   */
  pastedTextTooLarge: (bytes: number, limitBytes: number) =>
    `This text is ${sizeOverLimit(bytes, limitBytes)} MB. DiffDoc compares pasted text up to ${Math.round(limitBytes / MB)} MB.` as const,
  tooManyPages: (pages: number) =>
    `This PDF has ${pages} pages. DiffDoc compares up to ${LIMITS.documentPages} pages.` as const,
  /** The section 8 page message, for a Word file (SPEC Stage 4 decision 38). */
  tooManyPagesWord: (pages: number) =>
    `This Word file has ${pages} pages. DiffDoc compares up to ${LIMITS.documentPages} pages.` as const,
  /**
   * Stage 13 Part F, the owner's answer of 2026-12-12, 13.20: the three new formats are named in
   * the page-limit message; N is the file's own count and the limit is read from LIMITS.
   */
  tooManyPagesOdt: (pages: number) =>
    `This ODT file has ${pages} pages. DiffDoc compares up to ${LIMITS.documentPages} pages.` as const,
  tooManyPagesRtf: (pages: number) =>
    `This RTF file has ${pages} pages. DiffDoc compares up to ${LIMITS.documentPages} pages.` as const,
  tooManyPagesDoc: (pages: number) =>
    `This DOC file has ${pages} pages. DiffDoc compares up to ${LIMITS.documentPages} pages.` as const,
  /**
   * Stage 12 Part H, the owner's answer of 2026-11-30, 12.19: the sentence names every pair
   * the engine really compares, and no other: two PDF files, two Word files, two text or code
   * files (any two of them, by the pairing rule of 12.1), two images, or two SVG files. It
   * never invites a PDF with a Word file, which the engine refuses.
   *
   * Stage 13 Part F, the owner's answer of 2026-12-12, 13.19, word for word.
   */
  cannotPair:
    "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, two images, or two SVG files.",
  /** `extension` is a real extension, without its dot. */
  unsupportedFormat: (extension: string) => `DiffDoc doesn't support .${extension} files. ${COMPARES}` as const,
  /** For a file with no extension whose bytes are no known type (SPEC "Stage 3 decisions" 27). */
  unsupportedKind: `DiffDoc doesn't support this kind of file. ${COMPARES}` as const,
  passwordProtected: "This PDF is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  /** The section 8 password message, for a Word file (SPEC Stage 4 decision 47). */
  passwordProtectedWord: "This Word file is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  /**
   * Stage 13 Part F, the owner's answer of 2026-12-12, 13.20, word for word: the two new formats
   * that can be password-protected. RTF has no password feature of its own, so it has no message.
   */
  passwordProtectedOdt: "This ODT file is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  passwordProtectedDoc: "This DOC file is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  /**
   * Stage 14 Part B, the owner's answer of 2026-12-16 to 14.12, word for word: one sentence per
   * format, as for ODT, RTF and DOC. The XLSX check is the `EncryptedPackage` stream the `.docx`
   * check already uses, and the XLS check is a `FILEPASS` record read before any cell; both are
   * built in the parts that read those formats. A CSV or a TSV has no password feature, so
   * nothing can show the last two sentences.
   */
  passwordProtectedXlsx: "This XLSX file is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  passwordProtectedXls: "This XLS file is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  passwordProtectedOds: "This ODS file is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  passwordProtectedCsv: "This CSV file is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  passwordProtectedTsv: "This TSV file is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  /**
   * Stage 14 Part E round 2, the owner's answer of 2026-12-18 to 14.51, word for word: a workbook
   * saved by Excel 95 or older (a BIFF5 or older BOF, or a stream named `Book`).
   */
  xlsExcel95OrOlder: "This XLS file was saved by Excel 95 or older, which DiffDoc doesn't read. Save it again as a newer XLS or XLSX and try again.",
  /**
   * Stage 14 Part B, the owner's answer of 2026-12-16 to 14.25, word for word: the message of a
   * spreadsheet over the cell limit. `cells` is the file's own count and `limitCells` is the limit
   * that applies, read from LIMITS (`sheetCells` or `fileCells`, the owner's answer to 14.17).
   * The owner's answer of 2026-12-16 (evening) to 14.36: **one message serves both limits**
   * (both are 1,000,000, so a sheet over the limit is always a file over the limit).
   */
  spreadsheetTooManyCells: (cells: number, limitCells: number) =>
    `This spreadsheet has ${groupedDigits(cells)} cells. DiffDoc compares spreadsheets up to ${groupedDigits(limitCells)} cells.` as const,
  /**
   * Stage 14 Part B, the owner's answer of 2026-12-16 (evening) to 14.36, word for word: a file
   * with too many sheets. N is the file's own count and the limit is read from LIMITS.sheetCount.
   */
  spreadsheetTooManySheets: (sheets: number) =>
    `This spreadsheet has ${sheets} sheets. DiffDoc compares spreadsheets up to ${LIMITS.sheetCount} sheets.` as const,
  damaged: "This file is damaged and couldn't be opened.",
  unsafe: "This file couldn't be opened safely, so DiffDoc stopped.",
  /**
   * Stage 11 Part B (SPEC decision 198): a picture over the ceiling of LIMITS.imageCeilingMegapixels
   * is refused with a message that says how big the picture is, and not with the unsafe message,
   * which blamed the user's own photo. The size is the picture's own, read from its header.
   */
  pictureTooLarge: (pixels: number) =>
    `This picture is ${megapixelsOverLimit(pixels)} megapixels. DiffDoc opens pictures up to ${LIMITS.imageCeilingMegapixels} megapixels.` as const,
  /**
   * Stage 10 decision 188: the reading of one Markdown file took longer than
   * LIMITS.mdReadSeconds, so DiffDoc stopped. The parser cannot be interrupted from inside,
   * so the reading is timed from the outside (the page ends the comparison worker).
   */
  mdTooComplex: "This Markdown file is too complex for DiffDoc to read, so DiffDoc stopped.",
  identical: 'These two files are identical.',
  noDifferences: 'No differences found.',
  /**
   * Stage 7 Part F: the refusal of a file with more scanned pages than the limit (decision 5).
   * The wording was approved by the owner on 2026-11-10 (plan decision 13).
   */
  tooManyScannedPages: (pages: number) =>
    `This PDF has ${pages} scanned pages. DiffDoc reads up to ${LIMITS.scannedPages} scanned pages.` as const,
  /**
   * Decision 64: shown on document results with notes, comments or text boxes, which are never compared (decision 52).
   * Stage 13 Part F, the owner's answer of 2026-12-12, 13.22, word for word: one sentence for every
   * document format (DOCX, DOC, ODT and RTF); it replaces the sentence that said "inside Word files".
   */
  wordNotesNotCompared: "Notes, comments and text boxes inside document files aren't compared.",
  get reducedSize() {
    return `This image is larger than ${LIMITS.imageMegapixels} megapixels, so it was compared at reduced size. Very small changes may not show.` as const;
  },
  /** Stage 5 decision 91: shown when either image is an animated PNG or WebP. Information, not an error. */
  animatedFirstFrame: 'Only the first frame of an animated image is compared.',
  /** Stage 5 decision 89: the worker-start self-test found the browser's JPEG or WebP decoding altered. */
  browserAltersPictures: "This browser changes picture data, so these images can't be compared reliably here. Try another browser.",
  scanned: 'This file is a scan. DiffDoc read the text from the pages, so a few changes may be reading errors.',
  cancelled: 'Comparison cancelled. Nothing was uploaded.',
  /**
   * Stage 6 Part C2: a chosen file could not be read from the device while it was compared (it was changed or
   * moved on disk after it was chosen). Not a section 8 message.
   */
  fileUnreadable: "DiffDoc couldn't read a file. It may have been changed or moved. Please choose it again.",
  /** Stage 6 decision 145: the progress line while a PDF pair's pages are read. Not a refusal. */
  readingPage: (page: number, pages: number, file: 'old' | 'new') => `Reading page ${page} of ${pages} (${file} file)` as const,
  /** Decision 149 (o): the progress line while a Word pair's pictures are compared. Shown only when a pair needs comparing. */
  comparingPictures: (done: number, pairs: number) => `Comparing pictures: ${done} of ${pairs} done` as const,
  /**
   * Stage 6 Part E, decisions 145 and 147: the progress line on the result screen while a PDF pair's pages are drawn
   * and compared as pictures, after the page cards are shown. Not a refusal; gone when the result is complete.
   */
  checkingPictures: (done: number, pages: number) => `Checking pictures and page layout: ${done} of ${pages} ${pages === 1 ? 'page' : 'pages'} done` as const,
  /** Stage 6 Part F, decision 148: the page views of a PDF result while its pictures and layout are still checked. Not a refusal. */
  pagesWaiting: 'The pages can be viewed when the pictures and page layout are checked.',
  /** Decision 148: while the page shown is drawn. */
  drawingPage: 'Drawing the page…',
  /**
   * Stage 10 Part F2 (SPEC decision 195): a page that was drawn smaller than its full size, because
   * its longer side would be over the 4,000 px cap of Stage 10 Part E2 (plan decision 11). The page
   * view says so, in the same quiet style as the other quiet lines. The wording is the owner's
   * (the proposal in `review-shots/s10-e2.md`, section 9, item 1).
   */
  pageDrawnSmaller: 'This page was drawn smaller, so very small changes may not show.' as const,
  /**
   * Stage 12 Part E4, the owner's answer of 2026-11-27, decision 12.15: the syntax colours are
   * drawn only when BOTH files of the pair are 100 KB or less, so a bigger pair is drawn without
   * colours and this quiet line says so, above the view. The wording is the owner's, word for word.
   */
  coloursOff: 'Colours are off for files over 100 KB, so the view stays fast.' as const,
  /** Decision 148, section 8: a page could not be drawn for a reason that is not the file's (a file that cannot be read any more says fileUnreadable). */
  pageNotDrawn: 'This page couldn’t be drawn.',
  /** Decision 148: a page only one file has. The pane of the missing side in Pages, and the note above the one-pane views. */
  noOldPage: 'No old page: this page was added.',
  noNewPage: 'No new page: this page was removed.',
  onlyInNewFile: 'This page is only in the new file.',
  onlyInOldFile: 'This page is only in the old file.',
  /**
   * Stage 6 Part K, decision 153: the plain-words line of the SVG picture view (SPEC 3.9). It says what the
   * picture shows, which may disagree with the source comparison: "These look identical." when the two
   * drawings have no area between them, and the number of areas when they have.
   */
  svgLooksIdentical: 'These look identical.',
  svgAreasDiffer: (count: number) => `${count} ${count === 1 ? 'area looks' : 'areas look'} different.`,
  /** Decision 153: a side of an SVG pair could not be drawn, so the picture view has nothing to show. */
  svgNotDrawn: "This picture couldn't be drawn.",
  /**
   * Decision 154: while the two drawings of an SVG pair are made and compared for the picture views.
   * Not a refusal: the source answer is already on screen.
   */
  drawingPicture: 'Drawing the picture…',
  /** Decision 154: the picture area that is selected, named in the quiet line under the picture. */
  svgAreaSelected: (where: string, label: string) => `${where} — ${label}`,
  /** Decision 154: an element that moved, named in the source view: the other place, in words. */
  svgMovedTo: (place: string) => `Moved to ${place}`,
  svgMovedFrom: (place: string) => `Moved from ${place}`,
  /**
   * Stage 7 Part E, decision 14: the markers of a card (SPEC 3.10), word for word. The cards
   * carry them as words, never as colour alone (UI-5).
   */
  markerReadFromScan: 'Read from a scan',
  markerUnsure: 'Unsure',
  /** Stage 7 Part E: why a card is marked "Unsure": one short line, in plain words. */
  unsureReason: 'This part of the scan was hard to read.',
  /**
   * Stage 7 Part E, decision 14: the progress line while the scanned pages are read. It counts the
   * pages: "Reading pages: N of M", M being the number of scanned pages to read.
   */
  readingScans: (done: number, pages: number) => `Reading pages: ${done} of ${pages}` as const,
  /**
   * Stage 7 Part E, decision 14: how long the reading may take, said before it starts. The minutes
   * come from the measured time one scanned page takes to read (SECONDS_PER_SCANNED_PAGE).
   */
  readingMayTake: (pages: number) => {
    const minutes = scanMinutes(pages);
    return `Reading ${pages} scanned ${pages === 1 ? 'page' : 'pages'} may take about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`;
  },
  /**
   * Stage 8 Part D (decision 171): the name of each switch, as the Ignore row shows it. The keys
   * are the names of the engine's options (`compare/options.ts`), so a switch cannot be shown
   * under a name the engine does not know.
   */
  switchName: {
    ignoreSpacing: 'Ignore spacing',
    ignoreCapitals: 'Ignore capitals',
    ignorePunctuation: 'Ignore punctuation',
    ignoreFormatting: 'Ignore formatting',
  },
  /**
   * Stage 8 Part D (decision 171): what a switch that is on hides, in words: "9 changes hidden by
   * Ignore spacing". The count is the engine's (SPEC decision 170); the screen never counts.
   */
  hiddenChanges: (count: number, name: string) =>
    `${count} ${count === 1 ? 'change' : 'changes'} hidden by ${name}` as const,
  /** Stage 8 Part D (decision 171): a switch that is on and hides nothing says so. */
  switchHidesNothing: (name: string) => `${name} hides nothing here.` as const,
  /**
   * Stage 8 Part D2 (decision 172): the progress line while the files are compared again, and what
   * was asked for: "Comparing again with Ignore spacing on…". The screen names the change it
   * asks for, so a click on a switch is never silent.
   */
  comparingAgain: (what: readonly string[]) => `Comparing again with ${what.join(' and ')}…` as const,
  /** Stage 8 Part D2 (decision 172): while the files are compared again, the result on screen is the old one. */
  resultNotUpdated: 'The result is not updated yet.' as const,
  /**
   * Stage 8 Part D2 (decision 172): what the image slider hides at its own cut-off: "2 changes
   * hidden at this sensitivity". The count is the engine's; the screen never counts.
   */
  hiddenAtSensitivity: (count: number) =>
    `${count} ${count === 1 ? 'change' : 'changes'} hidden at this sensitivity` as const,
  /**
   * Stage 8 Part D2 (decision 172): the list is empty because something is hidden, so the engine's
   * "No differences found." would be false. An image says so in its own words, and a document (or
   * an SVG) in its own.
   */
  noChangesAtSensitivity: 'No changes shown at this sensitivity.' as const,
  noChangesWithSwitches: 'No changes shown with these switches on.' as const,
  /**
   * Stage 8 Part E1 (decision 173): the filters. The Content menu's name, and one entry per
   * content type the result has, with its count: "Text (100)".
   */
  contentFilter: 'Content' as const,
  contentCount: (type: string, count: number) => `${type} (${count})` as const,
  /**
   * Stage 8 Part E1 (decision 173): while any filter is on, the line under the filters says how
   * many changes the list shows: "Showing 12 of 40 changes". The summary never follows a filter.
   */
  showingChanges: (shown: number, total: number) =>
    `Showing ${shown} of ${total} ${total === 1 ? 'change' : 'changes'}` as const,
  showAll: 'Show all' as const,
  /**
   * Stage 8 Part E1 (decision 173): the filters hide every change. Never "No differences found."
   * and never a tick: the files differ, and the changes are only hidden (the rule of decision 172 (i)).
   */
  noChangesMatchFilters: 'No changes match the filters' as const,
  /**
   * Stage 8 Part E2 (decision 174): the row of a repeated swap. Its label names the label the
   * cards share, or each label they carry, in list order, and the number of places:
   * "Text changed · 12 places". Its second line is the swap in words: "“Q4” → “Q1”".
   */
  groupPlaces: (labels: readonly string[], count: number) =>
    `${labels.join(', ')} · ${count} ${count === 1 ? 'place' : 'places'}` as const,
  swapWords: (removed: readonly string[], added: readonly string[]) =>
    `“${removed.join(' ')}” → “${added.join(' ')}”` as const,
  /**
   * Stage 8 Part F (decision 176): Text View shows the new file's wording, so something only the
   * old file has (a paragraph, a table, a table row, a header or footer) is one short struck line in
   * its place, so its card can be jumped to, with the first words of the old wording (the owner's
   * answer of 2026-11-15): "− removed (old line 12): The silver tower behind the square…". The old
   * place of a moved one says where it went: "moved to line 30: The patient orchard…".
   */
  textViewRemoved: (where: string, preview: string) =>
    `− removed${where ? ` (${where})` : ''}${preview ? `: ${preview}` : ''}` as string,
  textViewMovedTo: (where: string, preview: string) => `moved to ${where}${preview ? `: ${preview}` : ''}` as string,
  textViewMovedFrom: (where: string) => `Moved from ${where}` as const,
  /** Stage 8 Part F (decision 176): the current change has no line in Text View (a picture, a document property). */
  textViewAbsent: 'This change is not in Text View.' as const,
  /**
   * Stage 8 Part F (decision 177): the search box, above the change list. It finds changes and the
   * places in the text of both files: "3 changes · 7 places in the text". A result with no text (a
   * picture) says only how many changes. When nothing matches, the list says so and never "No
   * differences found."; when only the text matches, it says that plainly.
   */
  searchLabel: 'Search the changes and the text' as const,
  searchFound: (changes: number, places: number | undefined) =>
    `${changes} ${changes === 1 ? 'change' : 'changes'}${places === undefined ? '' : ` · ${places} ${places === 1 ? 'place' : 'places'} in the text`}` as string,
  searchNothing: (query: string) => `Nothing matches “${query}”` as const,
  searchOnlyText: (query: string, places: number) =>
    `No change matches “${query}”. It is in ${places} ${places === 1 ? 'place' : 'places'} in the text: Enter goes to ${places === 1 ? 'it' : 'them'}.` as const,
  searchClear: 'Clear' as const,
  /**
   * Stage 8 Part G (decision 178): a change of spacing is made visible. The changed spaces are drawn
   * as signs ("·" a space, "→" a tab, "↵" a line break), and a line whose only change is spacing has
   * the tag "Spacing changed". A screen reader hears the spacing in words: "2 spaces added".
   */
  spacingChanged: 'Spacing changed' as const,
  spacingWords: (spaces: number, tabs: number, breaks: number, added: boolean) => {
    const parts = [[spaces, 'space', 'spaces'], [tabs, 'tab', 'tabs'], [breaks, 'line break', 'line breaks']] as const;
    const named = parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
    return `${named.join(' and ')} ${added ? 'added' : 'removed'}` as string;
  },
  /**
   * Stage 9 Part B (plan decisions 2 and 9): the Export Report button and its menu. The name of
   * each export and one short line under it; why the button is off, in words; the privacy line at
   * the menu's foot, and the location line when the export holds a "GPS position" Metadata changed
   * card (decision 14 (b)).
   */
  exportReport: 'Export Report' as const,
  exportJson: 'JSON' as const,
  exportJsonHint: 'Every change with all its fields, for other programs' as const,
  exportHtml: 'HTML' as const,
  exportHtmlHint: 'One page that opens in any browser, with no script' as const,
  exportPng: 'PNG' as const,
  exportPngHint: 'One picture of the old and the new, with the changes marked' as const,
  /**
   * Stage 9 Part E2 (plan decision 8): the PDF report in the menu, and the progress line while it is
   * made (plan decision 10): "Making the PDF report: 40 of 100 changes".
   */
  exportPdf: 'PDF report' as const,
  exportPdfHint: 'A PDF of the changes, to read, print or send' as const,
  exportMakingProgress: (name: string, done: number, total: number) =>
    `Making the ${name}: ${done} of ${total} ${total === 1 ? 'change' : 'changes'}` as const,
  /**
   * Stage 9 Part F (plan decision 10): the progress line of an export whose slow work is its
   * pictures, not its changes: "Making the HTML export: 20 of 100 pictures".
   */
  exportMakingPictures: (name: string, done: number, total: number) =>
    `Making the ${name} export: ${done} of ${total} ${total === 1 ? 'picture' : 'pictures'}` as const,
  /** Stage 9 Part E2 (plan decision 10): the button that stops a slow export. */
  exportCancel: 'Cancel' as const,
  /** Stage 9 Part C: while an export is made, the button is off and says so. */
  exportMaking: (name: string) => `Making the ${name} export…` as const,
  /** Stage 9 Part F: the line while the PDF report is made: it is a report, not an export of a file. */
  exportMakingReport: 'Making the PDF report…' as const,
  exportOffComparing: 'Export is off while the files are compared again.' as const,
  exportOffPages: 'Export is off until the pictures and page layout are checked.' as const,
  /** Stage 9 Part D: an SVG's two drawings are drawn as soon as the result opens; an export made
   * before they are ready would hold no picture, so the button is off until they are. */
  exportOffDrawing: 'Export is off until the drawings are ready.' as const,
  exportPrivacy: 'Exports hold the words and pictures of your files. They are made on your device.' as const,
  exportGps: 'This export includes location data from your pictures.' as const,
  /**
   * Stage 9 Part B (plan decision 1): the "Left out of this export" block, at the top of every
   * export. One line for each filter that is on, the search, each switch that is on with its hidden
   * count, and the slider's cut-off with its hidden count; "Every change is included." when nothing
   * is left out. The switch lines use the Ignore row's own words (decision 171 (e)).
   */
  leftOutTitle: 'Left out of this export' as const,
  everyChangeIncluded: 'Every change is included.' as const,
  leftOutType: (type: string) => `${type} changes are left out by a filter.` as const,
  leftOutContent: (type: string) => `${type} changes are left out by the Content filter.` as const,
  leftOutSearch: (query: string) => `Only the changes that match the search “${query}” are included.` as const,
  leftOutSwitch: (name: string, count: number) =>
    (count > 0 ? `${count} ${count === 1 ? 'change' : 'changes'} hidden by ${name}.` : `${name} hides nothing here.`) as string,
  leftOutSensitivity: (percent: number, hidden: number) =>
    `Sensitivity set to ignore colour differences under ${percent}%${hidden > 0 ? `: ${hidden} ${hidden === 1 ? 'change' : 'changes'} hidden at this sensitivity` : ''}.` as string,
  /**
   * Stage 9 Part C (plan decision 15 (b)): the HTML export's page pictures are cut at a number of
   * page pairs. The pages that are left out keep their changes in the list, with their location;
   * this line says so at the top of the export.
   */
  leftOutPagePictures: (shown: number, leftOut: number) =>
    `Page pictures are shown for the first ${shown} changed pages; the other ${leftOut} are listed without a picture.` as string,
  /**
   * Stage 9 Part E2a (the owner's answer of 2026-11-16): a Word picture card's picture is not in
   * the PDF report: the engine does not give the page the picture's pixels, and no engine change is
   * made in Part E2a. The report says so, so a reader is never left guessing.
   */
  pdfNoPicture: 'The picture is not shown in this report; open the comparison in DiffDoc to see it.' as const,
  /**
   * Stage 9 Part E2 (plan decisions 1, 7 and 8): the PDF report's own wording: its title, the
   * headings of its summary page, and the link to the first change.
   */
  pdfTitle: 'DiffDoc — PDF report' as const,
  pdfTotalsByType: 'Totals by change type' as const,
  pdfTotalsByContent: 'Totals by content type' as const,
  pdfChanges: 'Changes' as const,
  pdfFirstChange: (text: string) => `First change: ${text}` as const,
  /** Stage 9 Part E2 (the owner's answer of 2026-11-16): the two drawings of an SVG pair, after the list. */
  pdfDrawings: 'The two drawings' as const,
  /**
   * Stage 9 Part D (plan decision 6): the PNG export stops when the picture would be too tall, and says
   * how many changes are not in it. The line is at the top of the picture (in the "Left out" block) and at
   * its foot.
   */
  pngMoreChanges: (count: number) =>
    `and ${count} more ${count === 1 ? 'change' : 'changes'}: see the PDF or HTML export` as string,
  /** Stage 9 Part B (plan decision 14 (a)): the time an export was made, and the time of the comparison when it differs. */
  exportedAt: 'Exported at' as const,
  comparedAt: 'Compared at' as const,
  /**
   * Stage 10 Part B (plan decision 3, the owner's decision of 2026-11-17): the "How to check this
   * yourself" text, for Stage 11's Privacy page. The words are the plan's, word for word
   * (docs/STAGE10_PLAN.md, Part B), as the owner rewrote them.
   *
   * It is shown nowhere: Stage 11 builds the Privacy page that shows it. It makes no promise about
   * working offline, because there is no offline cache in V1 (the owner's decision of 2026-11-17):
   * with the network off, every step ends in MESSAGES.partNotLoaded.
   */
  howToCheckYourself: "How to check this yourself. Open your browser's Network tab (in the developer tools) and compare two files. Every request goes to DiffDoc's own site, only to load its tools; none of them sends your file." as const,
  /**
   * Stage 10 Part B (plan decision 3, the owner's decision of 2026-11-17): a file of ours could
   * not be loaded, so the network is the problem and not the user's file. The old message ("This
   * file couldn't be opened safely, so DiffDoc stopped.") was false: the file is fine.
   */
  partNotLoaded: "DiffDoc couldn't load a part it needs. Check your internet connection and try again. Your files were not sent anywhere." as const,
  /**
   * The words of the About and Privacy sections (Stage 11 Part C, SPEC decision 199).
   *
   * They are the site's own words, in the shared language, so the page and the SPEC cannot
   * disagree. The Privacy section says only what the privacy proof of decision 186 proves.
   */
  aboutTitle: 'About DiffDoc' as const,
  aboutWhatHeading: 'What DiffDoc does' as const,
  aboutWhat: 'DiffDoc compares two versions of a file. You choose an old file and a new file, press Compare Files, and DiffDoc shows you exactly what changed: the words that were added, removed or changed, the pictures that are different, and where each change is.' as const,
  aboutFormats: 'It compares PDF and Word (DOCX and DOC) files, ODT and RTF files, text and code files (plain text, Markdown, and many kinds of code, settings and project files), images (PNG, JPG, WEBP) and SVG files.' as const,
  aboutCostHeading: 'What it costs' as const,
  aboutCost: 'Nothing. DiffDoc is free, there is no account, and there is nothing to sign up for.' as const,
  knownLimitsHeading: 'Known limits' as const,
  /**
   * The words of the "Paste text instead" disclosure (Stage 12 Part F, the owner's answers of
   * 2026-11-24, questions 12.6 and 12.7).
   *
   * A small disclosure under the two upload boxes: two text areas, the old text and the new text,
   * and a button that compares them as two plain text files. The words are the owner's, word for
   * word: "Paste text instead" (the summary), "Old text" and "New text" (the labels of the two
   * boxes, the owner's wording of 2026-11-28) and "Compare pasted text" (the button).
   */
  pasteInstead: 'Paste text instead' as const,
  pasteOldLabel: 'Old text' as const,
  pasteNewLabel: 'New text' as const,
  pasteCompare: 'Compare pasted text' as const,
  /**
   * The names the result screen, the File details panel and every export show for a pasted pair
   * (Stage 12 Part F). The two texts become two in-memory plain text files, and these are their
   * names: there is no file on the disk, so the name is the label the site shows.
   */
  pastedOldName: 'Pasted old text' as const,
  pastedNewName: 'Pasted new text' as const,
  privacyTitle: 'Privacy' as const,
  privacyPromise: 'Your files are not uploaded. The comparison happens in your own browser, on your own device. There is no account, and nothing about what you compare is tracked.' as const,
  privacyToolsHeading: 'What DiffDoc loads from its own site' as const,
  privacyToolsLead: 'DiffDoc loads the tools it needs from its own site, and from nowhere else. None of them carries any of your files.' as const,
  privacyLicences: 'Licences:' as const,
  privacyInternet: 'DiffDoc needs the internet to load its tools, and your files are still never sent anywhere.' as const,
  /**
   * The tools the site loads from its own origin, and the licence served beside each of them
   * (Stage 11 Part C, SPEC decision 199; decisions 131, 159 and 183). The paths are the ones the
   * build serves: the PDF reader's files under /pdfjs/, the reading engine's files under
   * /tesseract/ and the report's font under /fonts/.
   */
  get loadedTools(): readonly LoadedTool[] {
    return [
      {
        name: 'The PDF reader',
        why: 'To read a PDF\'s pages and words.',
        licences: [
          { label: 'The reader\'s licence (Apache 2.0)', path: 'pdfjs/wasm/LICENSE_PDFJS_JBIG2' },
          { label: 'The JPEG 2000 reader\'s licence', path: 'pdfjs/wasm/LICENSE_OPENJPEG' },
          { label: 'The JBIG2 reader\'s licence', path: 'pdfjs/wasm/LICENSE_JBIG2' },
        ],
      },
      {
        name: 'The standard fonts for the PDF reader',
        why: 'So a PDF that has no fonts of its own looks the same everywhere.',
        licences: [
          { label: 'The Foxit fonts\' licence', path: 'pdfjs/standard_fonts/LICENSE_FOXIT' },
          { label: 'The Liberation fonts\' licence', path: 'pdfjs/standard_fonts/LICENSE_LIBERATION' },
        ],
      },
      {
        name: 'The reading engine and its English model',
        why: 'To read the words on a scanned page.',
        licences: [
          { label: 'The reading engine\'s licence', path: 'tesseract/LICENSE.tesseract.js.md' },
          { label: 'The reading engine\'s core licence', path: 'tesseract/LICENSE.tesseract.js-core' },
          { label: 'The English model\'s licence', path: 'tesseract/LICENSE.tessdata' },
        ],
      },
      {
        name: 'The font for the PDF report',
        why: 'So the PDF report reads the same everywhere.',
        licences: [{ label: 'The SIL Open Font License', path: 'fonts/OFL-NotoSans.txt' }],
      },
      {
        name: 'The syntax colours',
        why: 'To colour the code of a code file.',
        licences: [{ label: 'The highlighter\'s licence (MIT, with Prism\'s own copyright)', path: 'licences/refractor-LICENSE.txt' }],
      },
      // Stage 13 Part F, the owner's answer of 2026-12-12, 13.23: "cfb, which opens DOC files
      // (Apache-2.0)". The name, what it is for and the licence label are the owner's words, in
      // the owner's order; the licence it names is served beside the others.
      {
        name: 'cfb',
        why: 'which opens DOC files',
        licences: [{ label: 'Apache-2.0', path: 'licences/cfb-LICENSE.txt' }],
      },
    ];
  },
  /**
   * The known limits in four groups (Stage 11 Part B, SPEC decision 198): the headings the user
   * opens, and the lines under them. `knownLimits` is derived from this list, so the two can
   * never disagree and no line is written twice.
   */
  get knownLimitGroups(): readonly KnownLimitGroup[] {
    return knownLimitGroups();
  },
  /**
   * Every known limit, in the order of the groups: the plain lines of the About section
   * (docs/STAGE7_PLAN.md section 7 and Stage 10 Part F2), one line each. The numbers come from
   * LIMITS, so raising a limit changes the line with it (locked decision 5).
   */
  get knownLimits(): readonly string[] {
    return knownLimitGroups().flatMap((group) => group.lines);
  },
} as const;

/**
 * Stage 7 Part E, decision 14: the measured time one scanned page takes to read, in seconds.
 *
 * Measured in Stage 7 Part B (review-shots/s7b.md) in Chromium on the built site: two files of 50
 * scanned pages each (100 pages of about 480 words), read at 300 dpi in grey, one page at a time:
 * 1,351,052 ms of reading, 13.5 s a page. It is the dense case, so the time the site says is an
 * upper bound and never a promise that is too small.
 */
export const SECONDS_PER_SCANNED_PAGE = 13.5;

/**
 * The minutes the reading of `pages` scanned pages may take, from the measured time a page takes
 * (SECONDS_PER_SCANNED_PAGE), rounded up: never less than a minute.
 */
export function scanMinutes(pages: number): number {
  return Math.max(1, Math.ceil((pages * SECONDS_PER_SCANNED_PAGE) / 60));
}

type Text<T> = T extends (...args: never[]) => infer R ? R : T;
type MessageText<K extends keyof typeof MESSAGES> = Text<(typeof MESSAGES)[K]>;

/** Why a comparison stopped before producing a result. */
export type RefusalMessage = MessageText<
  | 'fileTooLarge' | 'tooManyPages' | 'tooManyPagesWord' | 'tooManyPagesOdt' | 'tooManyPagesRtf' | 'tooManyPagesDoc'
  | 'tooManyScannedPages' | 'cannotPair' | 'unsupportedFormat' | 'unsupportedKind'
  | 'passwordProtected' | 'passwordProtectedWord' | 'passwordProtectedOdt' | 'passwordProtectedDoc'
  | 'passwordProtectedXlsx' | 'passwordProtectedXls' | 'passwordProtectedOds'
  | 'passwordProtectedCsv' | 'passwordProtectedTsv' | 'spreadsheetTooManyCells' | 'spreadsheetTooManySheets'
  | 'xlsExcel95OrOlder'
  | 'damaged' | 'unsafe' | 'pictureTooLarge' | 'browserAltersPictures' | 'fileUnreadable'
  | 'mdTooComplex'
>;

/** Shown alongside a result. */
export type NoticeMessage = MessageText<'identical' | 'noDifferences' | 'reducedSize' | 'animatedFirstFrame' | 'scanned' | 'wordNotesNotCompared'>;
