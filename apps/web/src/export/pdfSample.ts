// The sample report of Stage 9 Part E1: one PDF that shows what the maker can do, so the owner can
// accept the maker and the font before Part E2 builds the real report.
//
// The sample holds a line in each of the seven scripts (Latin, Greek, Cyrillic, Chinese,
// Japanese, Arabic, Hindi), a change of each kind (added, removed, modified, moved) with the
// screen's own wording, a table row (its cells separated as the Text View separates them, so it
// reads "Q4 | 1,400"), and a picture card with a real photograph's crops.
//
// This is a spike: the wording of the report itself (its notes) belongs in the engine's messages
// in Part E2, with the rest of the report.
import type { WordPart } from '@diffdoc/engine';
import { PDF_BODY_SIZE, PDF_COLOURS, PDF_LINE_HEIGHT, type PdfMaker } from './pdf.ts';

/** One line in one script. */
export interface SampleScript {
  readonly name: string;
  readonly text: string;
}

/** One change, as the screen words it. */
export interface SampleChange {
  readonly symbol: string;
  readonly label: string;
  readonly where: string;
  /** The detail line under the location, when the card has one. */
  readonly detail?: string;
  /** The changed words, in the screen's colours: the removed ones struck, the added ones highlighted. */
  readonly words?: readonly WordPart[];
  /** The old and the new value of the card, when it has them. */
  readonly oldValue?: string;
  readonly newValue?: string;
}

/** A table row: its cells as words, the old row and the new row. */
export interface SampleTableRow {
  readonly old: readonly WordPart[];
  readonly new: readonly WordPart[];
}

/** A picture card: the crops of the old and the new picture. */
export interface SamplePicture {
  readonly old?: string;
  readonly new?: string;
  readonly where: string;
}

/** Everything the sample holds. */
export interface SampleData {
  readonly scripts: readonly SampleScript[];
  readonly changes: readonly SampleChange[];
  readonly tableRow?: SampleTableRow;
  readonly picture?: SamplePicture;
}

/** The seven scripts of the sample. */
export const SAMPLE_SCRIPTS: readonly SampleScript[] = [
  { name: 'Latin', text: 'The quick brown fox jumps over the lazy dog.' },
  { name: 'Greek', text: 'Η γρήγορη καφέ αλεπού πηδάει πάνω από το τεμπέλικο σκυλί.' },
  { name: 'Cyrillic', text: 'Съешь же ещё этих мягких французских булок, да выпей чаю.' },
  { name: 'Chinese', text: '敏捷的棕色狐狸跳过了那只懒狗。' },
  { name: 'Japanese', text: '素早い茶色のキツネが怠け者の犬を飛び越えました。' },
  { name: 'Arabic', text: 'الثعلب البني السريع يقفز فوق الكلب الكسول.' },
  { name: 'Hindi', text: 'तेज़ भूरी लोमड़ी आलसी कुत्ते के ऊपर से कूद गई।' },
];

/**
 * The words of a change, for one side: the old side keeps the words only the old file has (they
 * are struck), the new side the words only the new file has (they are highlighted). This is what
 * the screen's Side by Side shows (and what the PNG export draws).
 */
export function wordsForSide(words: readonly WordPart[], side: 'old' | 'new'): WordPart[] {
  return words.filter((word) => word.op === 'same' || (side === 'old' ? word.op === 'removed' : word.op === 'added'));
}

/** The margin of the report, in points. */
const MARGIN = 48;

/** The width the text of the report takes. */
const TEXT_WIDTH = 595 - MARGIN * 2;

/** The colour of the background of a highlighted word (the screen's own). */
const HIGHLIGHT = '#e3f6ea';

/**
 * The words of a change, in the screen's colours: the removed ones struck through in red, the
 * added ones highlighted in green, the others in the text's colour. The words are laid out in the
 * width of the report, and the cursor is left below them.
 */
function drawWords(pdf: PdfMaker, words: readonly WordPart[], cursor: Cursor, x: number, width: number): void {
  let at = x;
  let baseline = cursor.y;
  for (const word of words) {
    const size = PDF_BODY_SIZE;
    const wordWidth = pdf.widthOf(word.text, size);
    if (at > x && at + wordWidth > x + width) {
      baseline += PDF_LINE_HEIGHT;
      at = x;
    }
    if (word.op === 'added') {
      pdf.highlight(at, baseline - size * 0.85, wordWidth, size * 1.15, HIGHLIGHT);
      pdf.line(word.text, at, baseline, { size, colour: PDF_COLOURS.added });
    } else if (word.op === 'removed') {
      pdf.line(word.text, at, baseline, { size, colour: PDF_COLOURS.removed });
      pdf.strike(at, baseline - size * 0.28, at + wordWidth, baseline - size * 0.28, PDF_COLOURS.removed);
    } else {
      pdf.line(word.text, at, baseline, { size, colour: PDF_COLOURS.text });
    }
    at += wordWidth;
  }
  cursor.y = baseline + PDF_LINE_HEIGHT;
}

/** A heading of the report. */
function heading(pdf: PdfMaker, cursor: Cursor, text: string): void {
  cursor.room(PDF_LINE_HEIGHT * 2);
  pdf.line(text, MARGIN, cursor.y, { size: 13, colour: PDF_COLOURS.text });
  cursor.y += PDF_LINE_HEIGHT + 6;
}

/** A paragraph of the report: it wraps, and it starts a new page when it does not fit. */
function paragraph(pdf: PdfMaker, cursor: Cursor, text: string): void {
  const size = 10;
  const lines = Math.ceil(pdf.widthOf(text, size) / TEXT_WIDTH) + 1;
  cursor.room(PDF_LINE_HEIGHT * lines);
  cursor.y = pdf.paragraph(text, MARGIN, cursor.y, TEXT_WIDTH, { size, colour: PDF_COLOURS.muted });
}

/**
 * Where the sample's page is: the next line, and a new page when a line does not fit.
 */
class Cursor {
  y: number;
  constructor(private readonly pdf: PdfMaker) {
    this.y = MARGIN + 28;
  }

  /** Makes room for `needed` points; a new page starts when they are not there. */
  room(needed: number): void {
    if (this.y + needed > this.pdf.height - MARGIN) {
      this.pdf.newPage();
      this.y = MARGIN + 28;
    }
  }
}

/**
 * Draws the sample report: the seven scripts, a change of each kind, the table row and the
 * picture card, with the notes of the maker at the end.
 */
export async function drawSampleReport(pdf: PdfMaker, data: SampleData): Promise<void> {
  const cursor = new Cursor(pdf);
  pdf.line('DiffDoc — the PDF report', MARGIN, cursor.y, { size: 20 });
  cursor.y += PDF_LINE_HEIGHT + 4;
  pdf.line('Stage 9 Part E1: the maker and the font. Made by jsPDF 4.2.1 with Noto Sans Regular, served from our own site.', MARGIN, cursor.y, { size: 10, colour: PDF_COLOURS.muted });
  cursor.y += PDF_LINE_HEIGHT + 14;

  heading(pdf, cursor, 'The seven scripts');
  for (const script of data.scripts) {
    cursor.room(PDF_LINE_HEIGHT);
    pdf.line(`${script.name}: ${script.text}`, MARGIN, cursor.y, { size: PDF_BODY_SIZE });
    cursor.y += PDF_LINE_HEIGHT;
  }
  cursor.y += 10;

  heading(pdf, cursor, 'A change of each kind');
  for (const change of data.changes) {
    const colour = change.symbol === '+' ? PDF_COLOURS.added : change.symbol === '−' ? PDF_COLOURS.removed : PDF_COLOURS.modified;
    cursor.room(PDF_LINE_HEIGHT * 3);
    pdf.line(`${change.symbol}  ${change.label}`, MARGIN, cursor.y, { size: PDF_BODY_SIZE, colour });
    const labelWidth = pdf.widthOf(`${change.symbol}  ${change.label}`, PDF_BODY_SIZE);
    pdf.line(change.where, MARGIN + labelWidth + 10, cursor.y, { size: PDF_BODY_SIZE, colour: PDF_COLOURS.muted });
    cursor.y += PDF_LINE_HEIGHT;
    if (change.words?.length) {
      cursor.room(PDF_LINE_HEIGHT * 3);
      drawWords(pdf, change.words, cursor, MARGIN + 14, TEXT_WIDTH - 14);
    }
    if (change.detail) {
      cursor.room(PDF_LINE_HEIGHT);
      pdf.line(change.detail, MARGIN + 14, cursor.y, { size: PDF_BODY_SIZE, colour: PDF_COLOURS.muted });
      cursor.y += PDF_LINE_HEIGHT;
    }
    if (change.oldValue !== undefined || change.newValue !== undefined) {
      const values = change.oldValue !== undefined && change.newValue !== undefined
        ? `${change.oldValue} → ${change.newValue}`
        : (change.oldValue ?? change.newValue ?? '');
      cursor.room(PDF_LINE_HEIGHT * 2);
      cursor.y = pdf.paragraph(values, MARGIN + 14, cursor.y, TEXT_WIDTH - 14, { size: PDF_BODY_SIZE, colour: PDF_COLOURS.muted });
    }
    cursor.y += 4;
  }

  if (data.tableRow) {
    heading(pdf, cursor, 'A table row');
    cursor.room(PDF_LINE_HEIGHT * 5);
    pdf.line('Old', MARGIN + 14, cursor.y, { size: PDF_BODY_SIZE, colour: PDF_COLOURS.muted });
    cursor.y += PDF_LINE_HEIGHT;
    drawWords(pdf, data.tableRow.old, cursor, MARGIN + 14, TEXT_WIDTH - 14);
    pdf.line('New', MARGIN + 14, cursor.y, { size: PDF_BODY_SIZE, colour: PDF_COLOURS.muted });
    cursor.y += PDF_LINE_HEIGHT;
    drawWords(pdf, data.tableRow.new, cursor, MARGIN + 14, TEXT_WIDTH - 14);
    cursor.y += 10;
  }

  if (data.picture) {
    const width = 190;
    cursor.room(PDF_LINE_HEIGHT * 2 + width * 0.75 + 30);
    heading(pdf, cursor, 'A picture card');
    pdf.line(data.picture.where, MARGIN, cursor.y, { size: PDF_BODY_SIZE, colour: PDF_COLOURS.muted });
    cursor.y += PDF_LINE_HEIGHT + 6;
    if (data.picture.old) {
      pdf.picture(data.picture.old, MARGIN, cursor.y, width, width * 0.75);
      pdf.line('Old', MARGIN, cursor.y + width * 0.75 + 12, { size: 9, colour: PDF_COLOURS.muted });
    }
    if (data.picture.new) {
      pdf.picture(data.picture.new, MARGIN + width + 30, cursor.y, width, width * 0.75);
      pdf.line('New', MARGIN + width + 30, cursor.y + width * 0.75 + 12, { size: 9, colour: PDF_COLOURS.muted });
    }
    cursor.y += width * 0.75 + 30;
  }

  heading(pdf, cursor, 'What the maker does');
  paragraph(pdf, cursor, 'Text in a script the font does not hold (Chinese, Japanese, Arabic, Hindi) is drawn by the browser into a small picture and put in this PDF: it stays readable, but it cannot be selected or searched here. The HTML export keeps it as real text.');
  paragraph(pdf, cursor, 'The font is Noto Sans Regular (SIL Open Font License), served from our own site with its licence in full beside it.');
}
