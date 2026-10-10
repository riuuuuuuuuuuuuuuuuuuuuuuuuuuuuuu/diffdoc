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
} as const;
