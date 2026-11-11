// The reading of a scanned page (Stage 7 Part C, step C1): the words of a page that has no
// text of its own, their confidences and their boxes.
//
// The reading engine is passed in (the way the Node SVG drawer of Stage 6 is passed in), so
// this file never imports tesseract.js and never knows where the engine comes from. The Node
// engine is readers/pdf/ocr.node.ts; the browser's own comes later (Part E).
//
// The boxes the engine gives are in pixels, at the resolution the page was drawn at; the
// layout code of the engine works in points, so every box is turned into points here
// (x 72 / dpi). No word is dropped here: dropping a word the reader is not sure of is Part D's
// work.

/** One word read from a scan. */
export interface OcrWord {
  /** The word as it was read. */
  readonly text: string;
  /** How sure the engine is: 0 (not sure at all) to 1 (certain). */
  readonly confidence: number;
  /** The word's box on the page, in PDF points, from the page's top left. */
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** One word as the engine gives it: its text, its confidence (0 to 100) and its box in pixels. */
export interface OcrReading {
  readonly text: string;
  readonly confidence0to100: number;
  readonly bboxPx: { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number };
}

/** A page of grey pixels: 8 bits a pixel, row by row, 0 black and 255 white. */
export interface GreyImage {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

/** The reading engine: it reads a page of grey pixels and gives the words it found. */
export interface OcrEngine {
  read(grey: GreyImage): Promise<OcrReading[]>;
  /** Ends the reading and lets the engine go. */
  close(): Promise<void>;
}

/** A length in pixels at `dpi` as points (1/72 inch): x 72 / dpi. */
export function pxToPt(px: number, dpi: number): number {
  return (px * 72) / dpi;
}

/**
 * The words of a scanned page, in points. Every word the engine gives comes back, with its
 * confidence turned into 0 to 1 and its box turned into points. Nothing is dropped here.
 */
export async function readScannedPage(engine: OcrEngine, grey: GreyImage, dpi: number): Promise<OcrWord[]> {
  const readings = await engine.read(grey);
  return readings.map((reading) => ({
    text: reading.text,
    confidence: reading.confidence0to100 / 100,
    box: {
      x: pxToPt(reading.bboxPx.x0, dpi),
      y: pxToPt(reading.bboxPx.y0, dpi),
      width: pxToPt(reading.bboxPx.x1 - reading.bboxPx.x0, dpi),
      height: pxToPt(reading.bboxPx.y1 - reading.bboxPx.y0, dpi),
    },
  }));
}
