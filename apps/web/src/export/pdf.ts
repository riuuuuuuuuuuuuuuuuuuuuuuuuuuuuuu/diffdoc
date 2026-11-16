// The maker of the PDF report (Stage 9 Part E1, plan decision 7): jsPDF 4.2.1, pinned exactly,
// with our own font (pdfFont.ts). jsPDF is loaded only when a PDF is made (PERF-4), so a
// comparison that is never exported never fetches it.
//
// The maker writes the report's text as real text (the font is embedded as a subset), and draws
// what the font does not hold as a picture (pdfText.ts). Every page is A4 and every position is
// in points.
import type { jsPDF } from 'jspdf';
import { PDF_FONT_FILE, PDF_FONT_NAME, PDF_FONT_URL, fetchPdfFont, fontCmap, textRuns, toBase64 } from './pdfFont.ts';
import { measureText, textPicture } from './pdfText.ts';

/** The colours of the report: the screen's own (the light theme), so the PDF reads like the site. */
export const PDF_COLOURS = {
  text: '#111827',
  muted: '#4b5563',
  added: '#16a34a',
  removed: '#dc2626',
  modified: '#a16207',
} as const;

/** How a line of text is drawn. */
export interface PdfLineOptions {
  /** The size in points. */
  readonly size?: number;
  /** The colour, as the screen writes it ("#111827"). */
  readonly colour?: string;
}

/** The size of the report's text, in points. */
export const PDF_BODY_SIZE = 10.5;

/** The distance between two lines of text, in points. */
export const PDF_LINE_HEIGHT = 15;

export interface PdfMakerOptions {
  /** Where the font is fetched from (our own origin). */
  readonly fontUrl?: string;
  /**
   * When true, the text is written in jsPDF's own font and no font is embedded in the PDF: the
   * size the font adds to a report is measured with it (Stage 9 Part E1).
   */
  readonly standardFont?: boolean;
}

/**
 * The PDF report's maker. Made with `PdfMaker.create()`: jsPDF is fetched then, and the font is
 * fetched from our own origin and put in the PDF as a subset.
 */
export class PdfMaker {
  private constructor(private readonly doc: jsPDF, private readonly cmap: ReadonlySet<number>) {}

  /** Makes a maker: jsPDF, then the font from our own origin. */
  static async create(options: PdfMakerOptions = {}): Promise<PdfMaker> {
    const { jsPDF: JsPdf } = await import('jspdf');
    const doc = new JsPdf({ unit: 'pt', format: 'a4', compress: true });
    const bytes = await fetchPdfFont(options.fontUrl ?? PDF_FONT_URL);
    if (!options.standardFont) {
      doc.addFileToVFS(PDF_FONT_FILE, toBase64(bytes));
      doc.addFont(PDF_FONT_FILE, PDF_FONT_NAME, 'normal');
      doc.setFont(PDF_FONT_NAME, 'normal');
    }
    return new PdfMaker(doc, fontCmap(bytes));
  }

  /** The width of the page, in points. */
  get width(): number {
    return this.doc.internal.pageSize.getWidth();
  }

  /** The height of the page, in points. */
  get height(): number {
    return this.doc.internal.pageSize.getHeight();
  }

  /** The width a line of text takes, in points. */
  widthOf(text: string, size = PDF_BODY_SIZE): number {
    this.doc.setFontSize(size);
    let width = 0;
    for (const run of textRuns(text, this.cmap)) {
      if (run.picture) {
        const measured = measureText(run.text, size);
        width += measured?.width ?? 0;
      } else {
        width += this.doc.getTextWidth(run.text);
      }
    }
    return width;
  }

  /**
   * Draws one line of text, its baseline at `y`, and returns the width it took. The text the font
   * holds is written as text; the rest is drawn as a picture by the browser.
   */
  line(text: string, x: number, y: number, options: PdfLineOptions = {}): number {
    const size = options.size ?? PDF_BODY_SIZE;
    this.doc.setFontSize(size);
    this.doc.setTextColor(options.colour ?? PDF_COLOURS.text);
    let at = x;
    for (const run of textRuns(text, this.cmap)) {
      if (run.picture) {
        const picture = textPicture(run.text, size, options.colour ?? PDF_COLOURS.text);
        if (!picture) continue;
        this.doc.addImage(picture.dataUrl, 'PNG', at, y - picture.ascent, picture.width, picture.height);
        at += picture.width;
      } else {
        this.doc.text(run.text, at, y);
        at += this.doc.getTextWidth(run.text);
      }
    }
    return at - x;
  }

  /**
   * Draws a text as lines that fit `width`, and returns the baseline of the line below them. A
   * word too long for the width is left as it is, so nothing is lost.
   */
  paragraph(text: string, x: number, y: number, width: number, options: PdfLineOptions = {}): number {
    const size = options.size ?? PDF_BODY_SIZE;
    const words = text.split(' ');
    let line = '';
    let baseline = y;
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && this.widthOf(candidate, size) > width) {
        this.line(line, x, baseline, options);
        baseline += PDF_LINE_HEIGHT;
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) {
      this.line(line, x, baseline, options);
      baseline += PDF_LINE_HEIGHT;
    }
    return baseline;
  }

  /** Puts a picture (a PNG data URL) on the page, its top left corner at (x, y). */
  picture(dataUrl: string, x: number, y: number, width: number, height: number): void {
    this.doc.addImage(dataUrl, 'PNG', x, y, width, height);
  }

  /** A filled rectangle, the background of a highlighted word. */
  highlight(x: number, y: number, width: number, height: number, colour: string): void {
    this.doc.setFillColor(colour);
    this.doc.rect(x, y, width, height, 'F');
  }

  /** A straight line, the strike through a removed word. */
  strike(x1: number, y1: number, x2: number, y2: number, colour: string, width = 0.6): void {
    this.doc.setDrawColor(colour);
    this.doc.setLineWidth(width);
    this.doc.line(x1, y1, x2, y2);
  }

  /** Starts a new page. */
  newPage(): void {
    this.doc.addPage();
  }

  /** The PDF's bytes. */
  bytes(): Uint8Array {
    return new Uint8Array(this.doc.output('arraybuffer') as ArrayBuffer);
  }
}
