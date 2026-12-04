// The maker of the PDF report (Stage 9 Part E1, plan decision 7; the report itself in Part E2a,
// plan decisions 1, 7 and 8): jsPDF 4.2.1, pinned exactly, with our own font (pdfFont.ts). jsPDF is
// loaded only when a PDF is made (PERF-4), so a comparison that is never exported never fetches it.
//
// The maker writes the report's text as real text (the font is embedded as a subset), and draws
// what the font does not hold as a picture (pdfText.ts). Every page is A4 and every position is
// in points.
//
// The report (drawPdfReport) is drawn from the plan of export/pdfReport.ts, which is made from the
// export model, so the report cannot disagree with the screen.
import type { jsPDF } from 'jspdf';
import { LoadFailure, MESSAGES, type WordPart } from '@diffdoc/engine';
import { PDF_FONT_FILE, PDF_FONT_NAME, PDF_FONT_URL, fetchPdfFont, fontCmap, textRuns, toBase64 } from './pdfFont.ts';
import { measureText, textPicture } from './pdfText.ts';
import { hasLongLine, shortWords } from '../shortLine.ts';
import type { PdfEntry, PdfPicture, PdfReport, PdfSummaryItem } from './pdfReport.ts';

/** The colours of the report: the screen's own (the light theme), so the PDF reads like the site. */
export const PDF_COLOURS = {
  text: '#111827',
  muted: '#4b5563',
  added: '#16a34a',
  removed: '#dc2626',
  modified: '#a16207',
  link: '#1463ff',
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

/** The margin of the report, in points. */
export const PDF_MARGIN = 48;

/** Where the text of a page starts: the top margin, a little below it. */
const PAGE_TOP = PDF_MARGIN + 26;

/** The width the text of the report takes. */
export const PDF_TEXT_WIDTH = 595 - PDF_MARGIN * 2;

/** The colour of the background of a highlighted word (the screen's own). */
const HIGHLIGHT = '#e3f6ea';

/**
 * The gap between two words that would touch (the owner's fix of 2026-11-16): the old word struck
 * through in red and the new word highlighted in green keep a little distance, so the reader sees
 * where one ends and the other begins.
 */
export const PDF_WORD_GAP = 3;

/**
 * A word too long for the line, broken at the character into the pieces that fit (the owner's
 * answer of 2026-12-03, 12.39): the whole word is in the report and can be seen, nothing is lost
 * and nothing is doubled.
 *
 * `measure` is how wide a text is (the maker's own widthOf). The pieces, put one after the other,
 * are the word itself. A word that fits is one piece, and a single character that is wider than the
 * line stays as it is (there is nowhere to break it).
 *
 * The word is measured once, and every piece is found with a few measurements around it: a word of
 * a million characters is broken without measuring the million characters again for every piece.
 */
export function splitToWidth(text: string, width: number, measure: (text: string) => number): string[] {
  if (width <= 0 || !text) return [text];
  const whole = measure(text);
  if (whole <= width) return [text];
  // The average width of a character of this word.
  const perChar = whole / text.length;
  const pieces: string[] = [];
  let at = 0;
  while (at < text.length) {
    const left = text.length - at;
    // How many characters fit, at the average width of a character of this word.
    const guess = Math.max(1, Math.min(left, Math.floor(width / perChar)));
    // The longest prefix that fits: a search over the number of characters. The piece that comes
    // out is never wider than the line (a single character that is wider than the line is the one
    // exception: there is nowhere to break it).
    let lo = 1, hi = Math.min(left, guess + 64), best = 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (measure(text.slice(at, at + mid)) <= width) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    pieces.push(text.slice(at, at + best));
    at += best;
  }
  return pieces;
}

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
    let JsPdf: typeof import('jspdf').jsPDF;
    try {
      ({ jsPDF: JsPdf } = await import('jspdf'));
    } catch (error) {
      // jsPDF could not be loaded: the network, not the user's file, is the problem
      // (Stage 10 Part B, decision 186).
      throw new LoadFailure(`The PDF report's maker could not be loaded: ${error instanceof Error ? error.message : String(error)}`);
    }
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

  /** The number of the page being drawn, from 1. */
  get page(): number {
    return this.doc.getCurrentPageInfo().pageNumber;
  }

  /** How many pages the PDF has. */
  get pages(): number {
    return this.doc.getNumberOfPages();
  }

  /** Draws on another page of the same PDF (the summary page's link to the first change). */
  setPage(page: number): void {
    this.doc.setPage(page);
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
   * word too long for the width is broken at the character (the owner's answer of 2026-12-03,
   * 12.39), so the whole word is in the report and can be seen, and the lines go onto the next page
   * when the page is full.
   */
  paragraph(text: string, x: number, y: number, width: number, options: PdfLineOptions = {}): number {
    const size = options.size ?? PDF_BODY_SIZE;
    const words = text.split(' ');
    let line = '';
    let baseline = y;
    const draw = (value: string): void => {
      if (baseline + PDF_LINE_HEIGHT > this.height - PDF_MARGIN) {
        this.newPage();
        baseline = PAGE_TOP;
      }
      this.line(value, x, baseline, options);
      baseline += PDF_LINE_HEIGHT;
    };
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (line && this.widthOf(candidate, size) > width) {
        draw(line);
        line = word;
      } else {
        line = candidate;
      }
    }
    if (line) {
      if (this.widthOf(line, size) > width) {
        for (const piece of splitToWidth(line, width, (piece) => this.widthOf(piece, size))) draw(piece);
      } else draw(line);
    }
    return baseline;
  }

  /**
   * Puts a picture on the page, its top left corner at (x, y). The picture is a data URL: a JPEG
   * (a page picture, Stage 9 Part F) or a PNG (an area's crops, an SVG's drawings). jsPDF puts a
   * JPEG into the PDF as it is, and a PNG is decoded and encoded again, which is slow.
   */
  picture(dataUrl: string, x: number, y: number, width: number, height: number): void {
    this.doc.addImage(dataUrl, dataUrl.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', x, y, width, height);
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

  /**
   * A link to another page of the same PDF: the summary page's link to the first change (decision
   * 8). `page` is the page to go to, from 1; `top` is where on it, in points from the top.
   */
  link(x: number, y: number, width: number, height: number, page: number, top: number): void {
    // jsPDF's link takes the page as the pages are numbered (the first page is 1).
    this.doc.link(x, y, width, height, { pageNumber: page, top, magFactor: 'XYZ' });
  }

  /** Starts a new page. */
  newPage(): void {
    this.doc.addPage();
  }

  /** The PDF's bytes. */
  bytes(): ArrayBuffer {
    return this.doc.output('arraybuffer') as ArrayBuffer;
  }
}

// ---------------------------------------------------------------------------------------------------
// The report itself.

/** What the drawing tells the screen while it works (plan decision 10). */
export interface PdfDrawOptions {
  /** Called after each change, so a slow report can say how far it is. */
  readonly onProgress?: ((done: number, total: number) => void) | undefined;
  /** Whether the report should stop (the user pressed Cancel). */
  readonly cancelled?: (() => boolean) | undefined;
  /**
   * The picture of a change, drawn when the change is reached: the crops of an image area, or the
   * page pair of a page card (decision 8). The browser draws it again, so nothing of the user's own
   * bytes goes into the report (PRV-6).
   */
  readonly pictureOf?: ((change: number) => Promise<PdfPicture | undefined>) | undefined;
}

/** Where the report is on the page: the next line, and a new page when a line does not fit. */
class Cursor {
  y: number;
  constructor(private readonly pdf: PdfMaker) {
    this.y = PDF_MARGIN + 26;
  }

  /** Makes room for `needed` points; a new page starts when they are not there. */
  room(needed: number): void {
    if (this.y + needed > this.pdf.height - PDF_MARGIN) {
      this.pdf.newPage();
      this.y = PAGE_TOP;
    }
  }
}

/** The colour of a change's symbol and label: the type's own colour (the colour rule of SPEC section 2). */
const typeColour = (type: 'Added' | 'Removed' | 'Modified') =>
  type === 'Added' ? PDF_COLOURS.added : type === 'Removed' ? PDF_COLOURS.removed : PDF_COLOURS.modified;

/**
 * The words the report draws for a change, and the note that goes with them (Stage 12 Part K,
 * round 3, the owner's answer of 2026-12-04, 12.41).
 *
 * A very long line is drawn shorter, around its change, in the same way the screen and the PNG
 * export shorten it: the same code (`shortLine.ts`), the same limit (`LIMITS.longLineChars`) and
 * the same note, word for word ("This line is very long, so only the part around the change is
 * shown.").
 *
 * The note is there when the change's line is too long to draw whole (the same rule the screen and
 * the PNG export use), and the words are the ones the cut leaves.
 */
export function reportWords(
  change: { readonly oldValue?: string | undefined; readonly newValue?: string | undefined },
  words: readonly WordPart[] | undefined,
): { readonly words: readonly WordPart[]; readonly note?: string } {
  if (!words?.length) return { words: [] };
  const note = hasLongLine([change]) ? MESSAGES.lineDrawnShorter : undefined;
  const shortened = shortWords(words);
  return { words: shortened.words, ...(note ? { note } : {}) };
}

/**
 * The words of a change, as the screen draws them: the removed words struck through in red, the
 * added words highlighted in green, the others in the text's colour. Two words that would touch
 * keep a small gap between them (the owner's fix of 2026-11-16). The cursor is left below them.
 *
 * A word too long for the line is broken at the character and carried onto the next line, and the
 * lines go onto the next page when the page is full (the owner's answer of 2026-12-03, 12.39): the
 * whole word is in the report and can be seen.
 */
function drawWords(pdf: PdfMaker, words: readonly WordPart[], cursor: Cursor, x: number, width: number): void {
  const size = PDF_BODY_SIZE;
  let at = x;
  let baseline = cursor.y;
  let previous: WordPart | undefined;
  /** The next line: a new page starts when this one is full. */
  const nextLine = (): void => {
    if (baseline + PDF_LINE_HEIGHT > pdf.height - PDF_MARGIN) {
      pdf.newPage();
      baseline = PAGE_TOP;
    } else baseline += PDF_LINE_HEIGHT;
  };
  const draw = (text: string, op: WordPart['op'], at2: number, baseline2: number, textWidth: number): void => {
    if (op === 'added') {
      pdf.highlight(at2, baseline2 - size * 0.85, textWidth, size * 1.15, HIGHLIGHT);
      pdf.line(text, at2, baseline2, { size, colour: PDF_COLOURS.added });
    } else if (op === 'removed') {
      pdf.line(text, at2, baseline2, { size, colour: PDF_COLOURS.removed });
      pdf.strike(at2, baseline2 - size * 0.28, at2 + textWidth, baseline2 - size * 0.28, PDF_COLOURS.removed);
    } else {
      pdf.line(text, at2, baseline2, { size, colour: PDF_COLOURS.text });
    }
  };
  for (const word of words) {
    if (!word.text) continue;
    const touches = previous !== undefined && !/\s$/.test(previous.text) && !/^\s/.test(word.text);
    if (touches) at += PDF_WORD_GAP;
    const wordWidth = pdf.widthOf(word.text, size);
    if (at > x && at + wordWidth > x + width) {
      nextLine();
      at = x;
    }
    if (at + wordWidth > x + width) {
      // The word is wider than the line: it is broken at the character, and the pieces follow one
      // another on the lines below (12.39).
      const pieces = splitToWidth(word.text, width, (piece) => pdf.widthOf(piece, size));
      for (const [k, piece] of pieces.entries()) {
        if (k > 0) { nextLine(); at = x; }
        const pieceWidth = pdf.widthOf(piece, size);
        draw(piece, word.op, at, baseline, pieceWidth);
        at += pieceWidth;
      }
      previous = word;
      continue;
    }
    draw(word.text, word.op, at, baseline, wordWidth);
    at += wordWidth;
    previous = word;
  }
  cursor.y = baseline + PDF_LINE_HEIGHT;
}

/** The width a picture is drawn at: it fits its column, and its own size is kept. */
function pictureWidth(size: { width: number; height: number }, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(1, size.width));
  return { width: Math.max(1, size.width * scale), height: Math.max(1, size.height * scale) };
}

/**
 * Lets the page breathe (Stage 9 Part F, plan decision 10): the report's drawings hold the page for
 * a while at a time, and the line under the button and the Cancel can only appear when the page is
 * free. The pause waits for the next frame, and never longer than a moment (a page that is not
 * shown never paints).
 */
function breathe(): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => finish());
    setTimeout(finish, 50);
  });
}

/**
 * A quiet line of the report: the location, the markers, the detail, the values. It wraps, so a
 * long one never runs off the page.
 */
function quietLine(pdf: PdfMaker, cursor: Cursor, text: string, x: number, width: number, size = 9.5): void {
  cursor.room(PDF_LINE_HEIGHT * 2);
  cursor.y = pdf.paragraph(text, x, cursor.y, width, { size, colour: PDF_COLOURS.muted });
}

/** The thumbnail of a change (decision 8): its crops, or the page pair with the box on it. */
function drawPicture(pdf: PdfMaker, picture: PdfPicture, cursor: Cursor): void {
  const max = picture.kind === 'page' ? 230 : 150;
  const old = picture.old ? pictureWidth(picture.old, max) : undefined;
  const newer = picture.new ? pictureWidth(picture.new, max) : undefined;
  const gap = 20;
  const height = Math.max(old?.height ?? 0, newer?.height ?? 0);
  cursor.room(height + 16);
  if (picture.title) {
    pdf.line(picture.title, PDF_MARGIN + 14, cursor.y, { size: 9, colour: PDF_COLOURS.muted });
    cursor.y += PDF_LINE_HEIGHT - 4;
  }
  let at = PDF_MARGIN + 14;
  if (picture.old && old) {
    pdf.picture(picture.old.src, at, cursor.y, old.width, old.height);
    pdf.line('Old', at, cursor.y + old.height + 10, { size: 8, colour: PDF_COLOURS.muted });
    at += old.width + gap;
  }
  if (picture.new && newer) {
    pdf.picture(picture.new.src, at, cursor.y, newer.width, newer.height);
    pdf.line('New', at, cursor.y + newer.height + 10, { size: 8, colour: PDF_COLOURS.muted });
  }
  cursor.y += height + 22;
}

/**
 * Draws the report: the summary page, then every change the list shows, in list order.
 *
 * The summary page holds the files compared, the times, the notices, the "Left out of this export"
 * block, the totals by change type and by content type, and a link to the first change (decision 8).
 * Every change holds its symbol and label, its location, its markers, its group, its words and a
 * thumbnail where a picture of the change exists.
 *
 * Returns false when the report was cancelled: nothing is saved then (plan decision 10).
 */
export async function drawPdfReport(pdf: PdfMaker, report: PdfReport, options: PdfDrawOptions = {}): Promise<boolean> {
  const cursor = new Cursor(pdf);
  // Where the summary page's link to the first change is, and where the first change is.
  let linkAt: { x: number; y: number; width: number } | undefined;
  let firstAt: { page: number; y: number } | undefined;

  for (const item of report.summary) {
    drawSummaryItem(pdf, cursor, item, (at) => { linkAt = at; });
  }
  if (!report.entries.length) {
    // Nothing to link to: the report is the summary page alone.
    return !options.cancelled?.();
  }

  // The changes start on a new page.
  pdf.newPage();
  cursor.y = PDF_MARGIN + 26;
  pdf.line(MESSAGES.pdfChanges, PDF_MARGIN, cursor.y, { size: 14 });
  cursor.y += PDF_LINE_HEIGHT + 10;

  const total = report.entries.length;
  let done = 0;
  for (const entry of report.entries) {
    if (options.cancelled?.()) return false;
    if (entry.kind === 'group') {
      cursor.room(PDF_LINE_HEIGHT * 2);
      const width = pdf.line(entry.label, PDF_MARGIN + 14, cursor.y, { size: PDF_BODY_SIZE, colour: PDF_COLOURS.text });
      if (entry.swap) pdf.line(entry.swap, PDF_MARGIN + 14 + width + 8, cursor.y, { size: PDF_BODY_SIZE, colour: PDF_COLOURS.muted });
      cursor.y += PDF_LINE_HEIGHT;
      quietLine(pdf, cursor, entry.where, PDF_MARGIN + 28, PDF_TEXT_WIDTH - 28);
      continue;
    }
    const change = entry.change;
    if (!firstAt) firstAt = { page: pdf.page, y: cursor.y - PDF_LINE_HEIGHT - 6 };
    cursor.room(PDF_LINE_HEIGHT * 2);
    pdf.line(`${change.number}.`, PDF_MARGIN, cursor.y, { size: 9.5, colour: PDF_COLOURS.muted });
    pdf.line(`${change.symbol}  ${change.label}`, PDF_MARGIN + 26, cursor.y, { size: PDF_BODY_SIZE, colour: typeColour(change.type) });
    cursor.y += PDF_LINE_HEIGHT;
    quietLine(pdf, cursor, change.where, PDF_MARGIN + 28, PDF_TEXT_WIDTH - 28);
    if (change.markers.length) quietLine(pdf, cursor, change.markers.join(' · '), PDF_MARGIN + 28, PDF_TEXT_WIDTH - 28);
    if (change.unsure) quietLine(pdf, cursor, change.unsure, PDF_MARGIN + 28, PDF_TEXT_WIDTH - 28);
    if (change.detail) quietLine(pdf, cursor, change.detail, PDF_MARGIN + 28, PDF_TEXT_WIDTH - 28);
    if (change.words?.length) {
      // A very long line is drawn shorter, around its change (12.41), with the note that says so.
      const shown = reportWords(change, change.words);
      if (shown.note) quietLine(pdf, cursor, shown.note, PDF_MARGIN + 28, PDF_TEXT_WIDTH - 28);
      cursor.room(PDF_LINE_HEIGHT * 2);
      drawWords(pdf, shown.words, cursor, PDF_MARGIN + 28, PDF_TEXT_WIDTH - 28);
    }
    for (const line of change.muted ?? []) quietLine(pdf, cursor, line, PDF_MARGIN + 28, PDF_TEXT_WIDTH - 28);
    if (change.note) quietLine(pdf, cursor, change.note, PDF_MARGIN + 28, PDF_TEXT_WIDTH - 28);
    if (change.picture) {
      const picture = await options.pictureOf?.(change.number);
      if (picture) drawPicture(pdf, picture, cursor);
      // The page breathes, so the line under the button and the Cancel can appear (Stage 9 Part F).
      await breathe();
    }
    cursor.y += 6;
    done++;
    options.onProgress?.(done, total);
  }

  // The two drawings of an SVG pair, once, after the list (the owner's answer of 2026-11-16).
  if (report.drawings) {
    cursor.room(PDF_LINE_HEIGHT * 2);
    pdf.line(MESSAGES.pdfDrawings, PDF_MARGIN, cursor.y, { size: 12 });
    cursor.y += PDF_LINE_HEIGHT + 6;
    const max = 230;
    const old = report.drawings.old ? pictureWidth(report.drawings.old, max) : undefined;
    const newer = report.drawings.new ? pictureWidth(report.drawings.new, max) : undefined;
    cursor.room((old?.height ?? 0) + 30);
    let at = PDF_MARGIN;
    if (report.drawings.old && old) {
      pdf.picture(report.drawings.old.src, at, cursor.y, old.width, old.height);
      pdf.line('Old Version', at, cursor.y + old.height + 10, { size: 8, colour: PDF_COLOURS.muted });
      at += old.width + 20;
    }
    if (report.drawings.new && newer) {
      pdf.picture(report.drawings.new.src, at, cursor.y, newer.width, newer.height);
      pdf.line('New Version', at, cursor.y + newer.height + 10, { size: 8, colour: PDF_COLOURS.muted });
    }
    cursor.y += (old?.height ?? 0) + 24;
    // The page breathes, so the line under the button and the Cancel can appear (Stage 9 Part F).
    await breathe();
  }

  // The summary page's link to the first change (decision 8): it is added at the end, when the
  // place of the first change is known.
  if (linkAt && firstAt) {
    const last = pdf.page;
    pdf.setPage(1);
    pdf.link(linkAt.x, linkAt.y, linkAt.width, PDF_LINE_HEIGHT, firstAt.page, firstAt.y);
    pdf.setPage(last);
  }
  return !options.cancelled?.();
}

/** One line of the summary page. */
function drawSummaryItem(pdf: PdfMaker, cursor: Cursor, item: PdfSummaryItem, onLink: (at: { x: number; y: number; width: number }) => void): void {
  switch (item.kind) {
    case 'title':
      cursor.room(PDF_LINE_HEIGHT * 2);
      pdf.line(item.text, PDF_MARGIN, cursor.y, { size: 19 });
      cursor.y += PDF_LINE_HEIGHT + 12;
      return;
    case 'name':
      cursor.room(PDF_LINE_HEIGHT * 2);
      cursor.y = pdf.paragraph(item.text, PDF_MARGIN, cursor.y, PDF_TEXT_WIDTH, { size: 14 });
      return;
    case 'heading':
      cursor.room(PDF_LINE_HEIGHT * 2);
      pdf.line(item.text, PDF_MARGIN, cursor.y, { size: 12 });
      cursor.y += PDF_LINE_HEIGHT + 4;
      return;
    case 'summary':
      cursor.room(PDF_LINE_HEIGHT * 2);
      pdf.line(item.text, PDF_MARGIN, cursor.y, { size: 11 });
      cursor.y += PDF_LINE_HEIGHT + 4;
      return;
    case 'bullet':
      cursor.room(PDF_LINE_HEIGHT * 2);
      cursor.y = pdf.paragraph(`· ${item.text}`, PDF_MARGIN + 10, cursor.y, PDF_TEXT_WIDTH - 10, { size: 10, colour: PDF_COLOURS.muted });
      return;
    case 'link': {
      cursor.room(PDF_LINE_HEIGHT);
      const width = pdf.line(item.text, PDF_MARGIN, cursor.y, { size: 10.5, colour: PDF_COLOURS.link });
      pdf.strike(PDF_MARGIN, cursor.y + 3, PDF_MARGIN + width, cursor.y + 3, PDF_COLOURS.link, 0.5);
      onLink({ x: PDF_MARGIN, y: cursor.y - PDF_BODY_SIZE, width });
      cursor.y += PDF_LINE_HEIGHT;
      return;
    }
    case 'muted':
    default:
      cursor.room(PDF_LINE_HEIGHT * 2);
      cursor.y = pdf.paragraph(item.text, PDF_MARGIN, cursor.y, PDF_TEXT_WIDTH, { size: 10, colour: PDF_COLOURS.muted });
      return;
  }
}
