// pdf.js's own helpers for drawing expect a page with a DOM. Inside our
// comparison worker there is none, so pages are drawn with three factories of
// our own (SPEC Stage 6 decision 131). pdf.js makes each with `new`, passing
// its options object.

/** Canvases are OffscreenCanvases; every one is set to 0 x 0 when pdf.js is done with it. */
export class OffscreenCanvasFactory {
  create(width: number, height: number) {
    if (width <= 0 || height <= 0) throw new Error('Invalid canvas size');
    const canvas = new OffscreenCanvas(width, height);
    return { canvas, context: canvas.getContext('2d', { willReadFrequently: true })! };
  }

  reset(entry: { canvas: OffscreenCanvas | null }, width: number, height: number) {
    if (!entry.canvas) throw new Error('Canvas is not specified');
    if (width <= 0 || height <= 0) throw new Error('Invalid canvas size');
    entry.canvas.width = width;
    entry.canvas.height = height;
  }

  destroy(entry: { canvas: OffscreenCanvas | null; context: unknown }) {
    if (!entry.canvas) throw new Error('Canvas is not specified');
    entry.canvas.width = 0;
    entry.canvas.height = 0;
    entry.canvas = null;
    entry.context = null;
  }
}

/**
 * Adds no filter. pdf.js's own builds SVG filters in `document`; without them,
 * transfer functions and high-contrast filters are not drawn (decision 131).
 */
export class NoFilterFactory {
  addFilter() { return 'none'; }
  addHCMFilter() { return 'none'; }
  addAlphaFilter() { return 'none'; }
  addLuminosityFilter() { return 'none'; }
  addHighlightHCMFilter() { return 'none'; }
  addSelectionHCMFilter() { return 'none'; }
  addSelectionFilter() { return 'none'; }
  addKnockoutFilter() { return 'none'; }
  createSelectionStyle() { return ''; }
  destroy() {}
}

type DataKind = 'cMapUrl' | 'standardFontDataUrl' | 'wasmUrl';

/**
 * Loads pdf.js's standard fonts with plain `fetch` from the folder URLs it is
 * given. pdf.js's own reads `document.baseURI`, which a worker does not have.
 */
export class FetchBinaryDataFactory {
  private readonly folders: Readonly<Record<DataKind, string | null>>;

  constructor({ cMapUrl = null, standardFontDataUrl = null, wasmUrl = null }: Partial<Record<DataKind, string | null>>) {
    this.folders = { cMapUrl, standardFontDataUrl, wasmUrl };
  }

  async fetch({ kind, filename }: { kind: DataKind; filename: string }): Promise<Uint8Array> {
    const folder = this.folders[kind];
    if (!folder) throw new Error(`No folder for ${kind}`);
    const response = await fetch(folder + filename);
    if (!response.ok) throw new Error(`Unable to load ${kind} ${filename}: ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  }
}
