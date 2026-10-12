// SPEC section 7 / locked decision 5. Every limit lives here and nowhere else,
// so it can be raised after real testing. MB means 1,000,000 bytes.

export const LIMITS = {
  anyFileBytes: 50_000_000,
  documentPages: 300,
  scannedPages: 50,
  imageMegapixels: 50,
  textBytes: 10_000_000,
  svgBytes: 10_000_000,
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
  /** Characters of text a PDF may hold; more is refused as unsafe (SPEC Stage 4 decision 67). */
  pdfMaxTextCharacters: 20_000_000,
} as const;
