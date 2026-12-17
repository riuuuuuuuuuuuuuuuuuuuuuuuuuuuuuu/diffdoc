// SPEC section 7 / locked decision 5. Every limit lives here and nowhere else,
// so it can be raised after real testing. MB means 1,000,000 bytes.

export const LIMITS = {
  anyFileBytes: 50_000_000,
  documentPages: 300,
  scannedPages: 50,
  imageMegapixels: 50,
  /**
   * An image above this is refused as unsafe, from its header, before any pixel
   * is decoded (SPEC Stage 5 decision 94). A megapixel is 1,000,000 pixels.
   */
  imageCeilingMegapixels: 120,
  textBytes: 2_000_000,
  /**
   * A Markdown file is compared up to this many bytes (SPEC Stage 10 decision 188). It is
   * smaller than the text limit, because the CommonMark parser costs the site about three
   * times as much memory as Node for a file of ordinary Markdown, and a file of 2 MB is
   * already over the 1 GB line of a comparison (the measurements are in
   * review-shots/s10-c1b.md).
   */
  mdBytes: 1_000_000,
  /**
   * A file read by the line reader (the code family) is compared up to this many bytes (Stage 12
   * Part E4, the owner's answer of 2026-11-27, decision 12.15). The same byte rule as the Markdown
   * limit above: MB means 1,000,000 bytes. A PAIR the pairing rule sends to the line reader (a
   * .txt with a .md, a .txt with a .py) is held to this limit on BOTH sides, whatever the two
   * files' own endings are, so the view is never drawn from a file the line reader cannot hold.
   */
  codeBytes: 1_000_000,
  /**
   * How long the reading of one Markdown file may take (SPEC Stage 10 decision 188). The
   * parser cannot be interrupted from inside, so the reading is timed from the outside: the
   * comparison worker says when it starts and stops reading a Markdown file, and the page
   * ends the worker after this many seconds, the same way Cancel ends it. The limit is for
   * Markdown reading only: no other format and no other stage has a time limit.
   */
  mdReadSeconds: 60,
  /**
   * How many characters of one line are drawn in the views (Stage 12 Part J, round 3, the owner's
   * answer of 2026-12-01, 12.32). A file that is one huge line is one row in the views, and the
   * browser lays out millions of characters in one row: a 5 MB line needs 1.9 GB and 16 seconds
   * in the Raw Changes table alone (the measurements are in review-shots/s12-j.md). So a line
   * longer than this is drawn shorter, around its change: the change and this many characters on
   * each side of it, cut at a token boundary.
   */
  longLineChars: 1_000,
  /**
   * How many rows a result may have before the document views draw only the rows near the screen
   * (Stage 12 Part J, round 3, the owner's answer of 12.30). A result of at most this many rows is
   * drawn whole, exactly as today.
   *
   * Stage 12 Part J, round 5, the owner's answer of 2026-12-02, 12.37: **3,000 rows**. The
   * heaviest case is a COLOURED file (both files 100 KB or less, so the syntax colours are drawn
   * and every token of a line is a span of its own): a coloured file of 3,000 lines was measured at
   * **641 MiB** (the measurements are in review-shots/s12-j.md). A coloured file of 5,000 short
   * lines would be about 950 MiB, at the 1 GB line, so 3,000 is the size that keeps the worst
   * case well under it.
   */
  windowRows: 3_000,
  svgBytes: 10_000_000,
  /**
   * The elements one SVG file may hold (SPEC Stage 6 decision 151). More than
   * this is refused as unsafe, so a file of half a million tiny shapes cannot
   * take the page with it.
   */
  svgMaxElements: 100_000,
  phoneWarningPages: 100,
  phoneWarningMegapixels: 25,
  // A Word file is a zip; these stop a zip bomb (SPEC Stage 4 decision 40).
  // Checked against the sizes the zip declares and again against the real
  // bytes while unpacking.
  zipEntries: 2_000,
  zipUnpackedBytes: 200_000_000,
  zipCompressionRatio: 100,
  /**
   * The ratio check starts once a file has unpacked past this many bytes
   * (decision 62): a real form with thousands of empty table cells packs
   * better than 100 to 1, and zipUnpackedBytes already bounds the damage.
   */
  zipRatioAfterBytes: 20_000_000,
  /** XML nested deeper than this is refused as unsafe (SPEC Stage 4 decision 48). */
  xmlMaxDepth: 256,
  /**
   * How deep an RTF file's groups may nest (Stage 13 Part B, the owner's answer of 2026-12-08,
   * 13.5). Deeper than this is refused before the body is parsed, by a scan of the bytes: the
   * same number as `xmlMaxDepth`.
   */
  rtfMaxDepth: 256,
  /**
   * How many streams and storages one Compound File container's directory may hold (Stage 13
   * Part B, the owner's answer of 2026-12-08, 13.5). The same number as `zipEntries`. The count
   * is made on the raw bytes, before any library opens the container.
   */
  cfbEntries: 2_000,
  /**
   * How deep a Markdown file may nest (SPEC Stage 10 decision 187). Deeper than
   * this is refused as unsafe, and the refusal is decided by a cheap count
   * before the CommonMark parser runs, because the parser reads a block's
   * content once for every level of nesting.
   */
  mdMaxDepth: 256,
  /** Characters of text a PDF may hold; more is refused as unsafe (SPEC Stage 4 decision 67). */
  pdfMaxTextCharacters: 20_000_000,
  /**
   * The cells one sheet of a spreadsheet may hold (Stage 14 Part B, the owner's answer of
   * 2026-12-16 to 14.17). Measured in the plan (section 8.4): 1,000,000 cells are read in 5.4 s
   * with 268 MB; 5,000,000 cells take 24.9 s and 943 MB, at the 1 GB line the project uses.
   */
  sheetCells: 1_000_000,
  /** The cells one spreadsheet file may hold, all its sheets together (the same answer, 14.17). */
  fileCells: 1_000_000,
  /**
   * The entries the shared-string table of a spreadsheet may hold (Stage 14 Part C round 2, the
   * owner's answer of 2026-12-17, 14.41: "the cell limit counts cells only … the shared-string
   * table has a cap of its own"). A file over it is refused with `MESSAGES.unsafe`, before the
   * table is kept. Measured in the plan (section 8.3): 1,000,000 entries with one cell take
   * 3.3 s and 275 MB when they are read whole.
   */
  sharedStringEntries: 1_000_000,
  /**
   * The sheets one spreadsheet file may hold (Stage 14 Part B, the owner's answer of 2026-12-16 to
   * 14.18). Measured: 500 sheets are read in 233 ms and 127 MB, so the number is a readability
   * bound, not a safety one; the zip limit of 2,000 entries already bounds the parts.
   */
  sheetCount: 200,
} as const;

/**
 * The reading's cut-offs (Stage 7 Part D, decisions 15 and 16): how sure the reader must be
 * of a word for it to be in the text that is compared, and how sure for a change that
 * touches it to be taken at face value.
 *
 * - `dropBelow`: a word read with less confidence than this is left out of the text, but it
 *   keeps its place in the layout (decision 16). It is dropped after the layout, so it can
 *   never split a paragraph.
 * - `unsureBelow`: a word read with less confidence than this is kept, and any change that
 *   touches it carries the "Unsure" marker.
 */
export const READING_CUTOFFS = {
  dropBelow: 0.4,
  unsureBelow: 0.7,
} as const;
