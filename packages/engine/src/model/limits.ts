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
  textBytes: 10_000_000,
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
   * How deep a Markdown file may nest (SPEC Stage 10 decision 187). Deeper than
   * this is refused as unsafe, and the refusal is decided by a cheap count
   * before the CommonMark parser runs, because the parser reads a block's
   * content once for every level of nesting.
   */
  mdMaxDepth: 256,
  /** Characters of text a PDF may hold; more is refused as unsafe (SPEC Stage 4 decision 67). */
  pdfMaxTextCharacters: 20_000_000,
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
