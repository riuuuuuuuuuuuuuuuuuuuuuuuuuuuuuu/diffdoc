// PDF lines into the shared language (Part C2; SPEC Stage 4 decisions 73 to 79).
//
// 1. Headers and footers: lines in the top or bottom HEADER_BAND of the page
//    whose text (numbers aside) repeats on at least HEADER_SHARE of the pages,
//    and on HEADER_MIN_PAGES pages, are taken out of the body. Numbers in them
//    that are the page number become page fields (decision 75).
// 2. Reading order: each page's body is cut recursively, at column gaps
//    first (vertical strips with no text) and otherwise at the widest
//    paragraph gap, and the pieces are read top to bottom, left to right.
// 3. Paragraphs: inside a piece, a step bigger than PARAGRAPH_GAP times the
//    normal line step for that font size, an indent, a change of font size
//    or a bullet (decision 88) starts a paragraph. Lines join
//    with a space; a hyphen at a line end before a lowercase letter is dropped.
// 4. One story: a paragraph that runs on past a column or page break is
//    joined with the next one (decision 76), never across a change of font
//    size (a heading) or before a list marker such as "b)". A paragraph's
//    page is the page where it starts. Every block is a plain paragraph: no headings, lists or
//    formatting are guessed from a PDF (decision 74).

import type { Block, DocumentModel, HeaderFooter, Inline, NotCompared, PageInfo, RunFormat } from '../../model/document.ts';
import { READING_CUTOFFS } from '../../model/limits.ts';
import type { LinePiece, PdfLine, PdfPageText, PdfText } from './read.ts';
import {
  COLUMN_GAP, DEFAULT_STEP, FULL_LINE, HEADER_BAND, HEADER_MIN_PAGES, HEADER_SHARE, INDENT, MIN_COLUMN_LINES, MIN_STEPS,
  PARAGRAPH_GAP, SAME_LINE, SIZE_CHANGE, STEP_CLUSTER, STEP_RANGE,
} from './thresholds.ts';

const PLAIN: RunFormat = { bold: false, italic: false, underline: false };

/**
 * Whether a word of a scanned page is dropped from the text that is compared (Stage 7 Part D,
 * decision 16): the reader was less sure of it than the cut-off. It keeps its place in the
 * layout, so it never splits a paragraph.
 */
const dropped = (piece: LinePiece): boolean =>
  piece.confidence !== undefined && piece.confidence < READING_CUTOFFS.dropBelow;

const median = (values: readonly number[]) => {
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
};

// ---------------------------------------------------------------- headers and footers

/** A line's text with every number made the same, so a header reads the same on every page. */
const shape = (text: string) => text.replace(/\d+/g, '#');

interface Band { readonly kind: 'header' | 'footer'; readonly lines: Map<number, PdfLine[]> }

/**
 * Takes the repeated header and footer lines out of the pages (decision 75).
 * Returns the body lines per page and, per kind, the lines on each page.
 */
export function splitHeadersFooters(pages: readonly PdfPageText[]): { body: PdfLine[][]; bands: Band[] } {
  const inBand = (page: PdfPageText, line: PdfLine, kind: 'header' | 'footer') =>
    kind === 'header' ? line.baseline >= page.height * (1 - HEADER_BAND) : line.baseline <= page.height * HEADER_BAND;
  const taken = pages.map(() => new Set<PdfLine>());
  const bands: Band[] = [];
  const needed = Math.max(HEADER_MIN_PAGES, Math.ceil(HEADER_SHARE * pages.length));
  for (const kind of ['header', 'footer'] as const) {
    // Which pages each shape appears on, in this band.
    const shapes = new Map<string, Set<number>>();
    pages.forEach((page, k) => {
      for (const line of page.lines) {
        if (!inBand(page, line, kind)) continue;
        const key = shape(line.text);
        const on = shapes.get(key) ?? new Set<number>();
        on.add(k);
        shapes.set(key, on);
      }
    });
    const repeated = new Set([...shapes].filter(([, on]) => on.size >= needed).map(([key]) => key));
    const lines = new Map<number, PdfLine[]>();
    pages.forEach((page, k) => {
      const mine = page.lines.filter((line) => inBand(page, line, kind) && repeated.has(shape(line.text)));
      if (!mine.length) return;
      for (const line of mine) taken[k]!.add(line);
      lines.set(page.number, mine);
    });
    bands.push({ kind, lines });
  }
  return { body: pages.map((page, k) => page.lines.filter((line) => !taken[k]!.has(line))), bands };
}

/**
 * The header or footer as one HeaderFooter: its lines on the first page it
 * appears on, numbered section 1, default variant, so the Word comparer
 * compares it (decision 75). A number is a page field when it equals its
 * page's number, or when the number at that spot counts up by one from page
 * to page (a file that starts at page 5 still works); any other number is text.
 */
export function bandToHeaderFooter(band: Band): HeaderFooter | undefined {
  const pages = [...band.lines.keys()].sort((a, b) => a - b);
  const first = pages[0];
  if (first === undefined) return undefined;
  const firstLines = band.lines.get(first)!;
  const isPageNumber = (line: PdfLine, run: number): boolean => {
    const key = shape(line.text);
    const seen = pages.flatMap((p) => {
      const same = band.lines.get(p)!.find((l) => shape(l.text) === key);
      const value = same ? Number(same.text.match(/\d+/g)?.[run]) : NaN;
      return Number.isFinite(value) ? [{ page: p, value }] : [];
    });
    if (seen.length < 2) return false;
    if (seen.every((s) => s.value === s.page)) return true;
    return seen.every((s, k) => k === 0 || s.value - seen[k - 1]!.value === s.page - seen[k - 1]!.page);
  };
  const inlines: Inline[] = [];
  firstLines.forEach((line, k) => {
    if (k > 0) inlines.push({ kind: 'text', text: '\n', format: PLAIN });
    let run = 0;
    let at = 0;
    for (const match of line.text.matchAll(/\d+/g)) {
      const index = match.index ?? 0;
      if (isPageNumber(line, run)) {
        if (index > at) inlines.push({ kind: 'text', text: line.text.slice(at, index), format: PLAIN });
        inlines.push({ kind: 'field', field: 'page', shown: match[0] });
        at = index + match[0].length;
      }
      run++;
    }
    if (at < line.text.length) inlines.push({ kind: 'text', text: line.text.slice(at), format: PLAIN });
  });
  return { kind: band.kind, section: 1, variant: 'default', page: first, inlines };
}

// ---------------------------------------------------------------- reading order

/** The normal line step for a font size (decision 88). */
export type LineSteps = (size: number) => number;

const sizeKey = (size: number) => Math.round(size * 10) / 10;

/**
 * The document's normal line step for each font size (decision 88): measured
 * between lines one under the other with the same size and left edge, as the
 * smallest common step. Steps outside STEP_RANGE times the font size are gaps
 * or overlaps, not line steps. The steps are sorted and grouped, each group
 * holding steps within STEP_CLUSTER of its smallest; the lowest group with at
 * least MIN_STEPS steps gives the normal step (its median), so the wider
 * steps between one-line paragraphs or list items never raise it. A size
 * without such a group uses a usual single spacing, DEFAULT_STEP times the size.
 */
export function lineSteps(pages: readonly (readonly PdfLine[])[]): LineSteps {
  const bySize = new Map<number, number[]>();
  for (const lines of pages) {
    const last = new Map<string, PdfLine>();
    for (const line of [...lines].sort((a, b) => b.baseline - a.baseline)) {
      const size = sizeKey(line.fontSize);
      const key = `${size}|${Math.round(line.x)}`;
      const above = last.get(key);
      last.set(key, line);
      if (!above) continue;
      const d = above.baseline - line.baseline;
      if (d < STEP_RANGE[0] * size || d > STEP_RANGE[1] * size) continue;
      const steps = bySize.get(size) ?? [];
      steps.push(d);
      bySize.set(size, steps);
    }
  }
  const normal = new Map<number, number>();
  for (const [size, steps] of bySize) {
    steps.sort((a, b) => a - b);
    for (let start = 0; start < steps.length;) {
      let end = start + 1;
      while (end < steps.length && steps[end]! <= steps[start]! * (1 + STEP_CLUSTER)) end++;
      if (end - start >= MIN_STEPS) { normal.set(size, median(steps.slice(start, end))!); break; }
      start = end;
    }
  }
  return (size) => normal.get(sizeKey(size)) ?? DEFAULT_STEP * size;
}

/**
 * Cuts a region into pieces in reading order (decision 73): at the widest
 * column gap if there is one, else at the widest paragraph gap; recursively.
 * A region of one column is never cut vertically.
 *
 * A scanned page (decision 165) is not cut between two lines that run on: its step says
 * nothing, so the words decide.
 */
export function readingOrder(lines: readonly PdfLine[], steps: LineSteps, size: number, scanned = false): PdfLine[][] {
  if (lines.length <= 1) return [lines.slice()];
  // Vertical: strips of x that no line covers.
  const spans = lines.map((l) => [l.x, l.x + l.width] as const).sort((a, b) => a[0] - b[0]);
  let best: { at: number; width: number } | undefined;
  let reach = spans[0]![1];
  for (const [start, end] of spans.slice(1)) {
    const gap = start - reach;
    if (gap >= COLUMN_GAP * size && (!best || gap > best.width)) {
      const cut = reach + gap / 2;
      const left = lines.filter((l) => l.x + l.width <= cut).length;
      if (left >= MIN_COLUMN_LINES && lines.length - left >= MIN_COLUMN_LINES) best = { at: cut, width: gap };
    }
    reach = Math.max(reach, end);
  }
  if (best) {
    const cut = best.at;
    return [
      ...readingOrder(lines.filter((l) => l.x + l.width <= cut), steps, size, scanned),
      ...readingOrder(lines.filter((l) => l.x + l.width > cut), steps, size, scanned),
    ];
  }
  // Horizontal: the widest step between rows that is a paragraph gap for the upper row's size.
  const rows = [...lines].sort((a, b) => b.baseline - a.baseline);
  let cutAt = -1;
  let widest = 0;
  for (let k = 1; k < rows.length; k++) {
    // A scanned page: two lines that run on are never a cut (decision 165).
    if (scanned && runsOnScan(rows[k - 1]!.text, rows[k]!.text)) continue;
    const gap = rows[k - 1]!.baseline - rows[k]!.baseline;
    if (gap > widest && gap > PARAGRAPH_GAP * steps(rows[k - 1]!.fontSize) && gap > SAME_LINE * rows[k]!.fontSize) { widest = gap; cutAt = k; }
  }
  if (cutAt > 0) {
    return [...readingOrder(rows.slice(0, cutAt), steps, size, scanned), ...readingOrder(rows.slice(cutAt), steps, size, scanned)];
  }
  return [rows.sort((a, b) => b.baseline - a.baseline || a.x - b.x)];
}

// ---------------------------------------------------------------- paragraphs and story

export interface PdfParagraph {
  text: string;
  /** The page it starts on. */
  readonly page: number;
  /** Its last line, and the widest line of the piece it is in: to tell whether it runs on. */
  lastWidth: number;
  pieceWidth: number;
  /**
   * The font sizes of its first and last lines, each as the line's main size and its largest size: a paragraph never
   * runs on into one of another size (decision 76).
   */
  readonly firstSize: LineSize;
  lastSize: LineSize;
  /**
   * The paragraph's words, one by one, with the spaces between them (Stage 7 Part C: a scanned
   * page's words, each with its box and its confidence). Absent for a digital page.
   */
  pieces?: LinePiece[];
}

/** A line's main size (most of its characters) and its largest size (decision 76). */
export interface LineSize { readonly main: number; readonly largest: number }
const lineSize = (line: PdfLine): LineSize => ({ main: line.fontSize, largest: line.largestSize ?? line.fontSize });
const sizesDiffer = (a: number, b: number) => Math.abs(b - a) > SIZE_CHANGE * a;

const endsSentence = (text: string) => /[.!?:;…"”’)\]]\s*$/.test(text);
const startsLower = (text: string) => /^\p{Ll}/u.test(text);
/** "a) ", "b. ": a list item, not running text that starts in lowercase (decision 76). */
const startsListMarker = (text: string) => /^\p{Ll}[).]\s/u.test(text);

/**
 * Whether a line of a scanned page runs on into the next one (Stage 7 polish, decision 165): the
 * line above does not end a sentence and the next starts in lower case.
 *
 * A scan's step is not measured like a digital page's: the reader gives the height of the ink,
 * not the size of the font, so the step between two lines of a scan is about twice the size the
 * layout works with, and a line break in the middle of a sentence looks like a paragraph gap.
 * The words are what tell a wrapped line from a new paragraph, so for a scanned page they are
 * what decides. A digital page is untouched (decision 76's rule still holds there).
 */
const runsOnScan = (before: string, after: string): boolean =>
  !endsSentence(before) && !startsListMarker(after) && startsLower(after);

/** Joins two pieces of running text: a hyphen at the end before a lowercase letter is dropped. */
export function joinText(before: string, after: string): string {
  if (/\p{L}-$/u.test(before) && startsLower(after)) return before.slice(0, -1) + after;
  return `${before} ${after}`;
}

/**
 * The words of two texts joined, the way joinText joins the texts: a space stands between
 * them, and a hyphen at the end before a lowercase letter is dropped, and it is dropped from
 * the word that carries it.
 */
export function joinPieces(before: readonly LinePiece[], after: readonly LinePiece[]): LinePiece[] {
  const first = before.map((piece) => piece.text).join('');
  const second = after.map((piece) => piece.text).join('');
  const hyphen = /\p{L}-$/u.test(first) && startsLower(second);
  const out = [...before];
  if (hyphen) {
    const last = out[out.length - 1]!;
    const text = last.text.replace(/-$/u, '');
    if (text) out[out.length - 1] = { ...last, text };
    else out.pop();
  }
  // The space that stands between the two texts stands with the word that follows it.
  const head = after[0]!;
  out.push(hyphen ? head : { ...head, text: ` ${head.text}` });
  return [...out, ...after.slice(1)];
}

/**
 * One piece's lines as paragraphs (decisions 73 and 88). A step bigger than
 * PARAGRAPH_GAP times the normal step for the size of the line above starts a
 * paragraph, as do an indent, a font size more than SIZE_CHANGE away from
 * the line above (so headings, titles and small labels stand alone; they are
 * still plain paragraphs, decision 74) and a bullet.
 *
 * A scanned page (decision 165): the step says nothing there, so two lines that run on (the line
 * above does not end a sentence and the next starts in lower case) stay one paragraph, whatever
 * the gap between them is.
 */
export function paragraphsOf(piece: readonly PdfLine[], page: number, steps: LineSteps, columnWidth = 0, scanned = false): PdfParagraph[] {
  const out: PdfParagraph[] = [];
  const pieceWidth = Math.max(columnWidth, ...piece.map((l) => l.width));
  let prev: PdfLine | undefined;
  for (const line of piece) {
    const gap = prev ? prev.baseline - line.baseline : 0;
    const wide = prev ? gap > PARAGRAPH_GAP * steps(prev.fontSize) : false;
    const indent = prev ? line.x - prev.x > INDENT * line.fontSize : false;
    const resized = prev ? Math.abs(line.fontSize - prev.fontSize) > SIZE_CHANGE * prev.fontSize : false;
    // A scanned page: the words, not the gap, say whether the line above runs on (decision 165).
    const runsOnLine = scanned && prev ? runsOnScan(prev.text, line.text) : false;
    const current = out.at(-1);
    if (!current || (wide && !runsOnLine) || indent || resized || line.bullet) {
      out.push({
        text: line.text, page, lastWidth: line.width, pieceWidth, firstSize: lineSize(line), lastSize: lineSize(line),
        ...(line.pieces ? { pieces: [...line.pieces] } : {}),
      });
    } else {
      current.text = joinText(current.text, line.text);
      current.lastWidth = line.width;
      current.lastSize = lineSize(line);
      if (current.pieces && line.pieces) current.pieces = joinPieces(current.pieces, line.pieces);
    }
    prev = line;
  }
  return out;
}

/**
 * Whether a paragraph runs on into the next one across a column or page
 * break (decision 76): the next starts in lowercase, or the paragraph ends
 * without a full stop or similar on a line that runs to the end of the line.
 * Never when the font size changes by more than SIZE_CHANGE (as inside a
 * piece, a heading stands alone) or the next starts with a list marker. The
 * size changes when both the lines' main sizes and their largest sizes differ:
 * a line mostly in smaller code still has text at the body size (Part C2 R2).
 */
export function runsOn(before: PdfParagraph, after: PdfParagraph): boolean {
  const [a, b] = [before.lastSize, after.firstSize];
  if (sizesDiffer(a.main, b.main) && sizesDiffer(a.largest, b.largest)) return false;
  if (startsListMarker(after.text)) return false;
  if (startsLower(after.text)) return true;
  return !endsSentence(before.text) && before.lastWidth >= FULL_LINE * before.pieceWidth;
}

/**
 * Every page's body as one story of paragraphs, in reading order. `scannedPages` are the pages
 * whose text was read from a scan: their lines are grouped by the words, not by the step
 * (decision 165).
 */
export function story(body: readonly PdfLine[][], pageNumbers: readonly number[], scannedPages: ReadonlySet<number> = new Set()): PdfParagraph[] {
  const all = body.flat();
  const steps = lineSteps(body);
  const size = median(all.map((l) => l.fontSize)) ?? 12;
  // The widest line starting at each left edge, across the document: what "runs to the end of the line" is measured against.
  const edge = (x: number) => Math.round(x / size);
  const widest = new Map<number, number>();
  for (const l of all) widest.set(edge(l.x), Math.max(widest.get(edge(l.x)) ?? 0, l.width));
  const out: PdfParagraph[] = [];
  let lastPiece: readonly PdfLine[] | undefined;
  let lastPage = -1;
  body.forEach((lines, k) => {
    const scanned = scannedPages.has(pageNumbers[k]!);
    for (const piece of readingOrder(lines, steps, size, scanned)) {
      if (!piece.length) continue;
      const paragraphs = paragraphsOf(piece, pageNumbers[k]!, steps, widest.get(edge(piece[0]!.x)) ?? 0, scanned);
      const first = paragraphs[0];
      const last = out.at(-1);
      // A new page, or a new column (a piece that starts higher than the last one ended), continues the
      // last paragraph when it runs on; a piece below a gap on the same column never does.
      const newColumn = lastPiece !== undefined && piece[0]!.baseline > lastPiece.at(-1)!.baseline;
      const continues = first && last && (lastPage !== k || newColumn);
      if (continues && runsOn(last, first)) {
        last.text = joinText(last.text, first.text);
        last.lastWidth = first.lastWidth;
        last.pieceWidth = first.pieceWidth;
        last.lastSize = first.lastSize;
        if (last.pieces && first.pieces) last.pieces = joinPieces(last.pieces, first.pieces);
        paragraphs.shift();
      }
      out.push(...paragraphs);
      lastPiece = piece;
      lastPage = k;
    }
  });
  return out;
}

// ---------------------------------------------------------------- the document

/** What pdf.js read, as the shared language. */
export function toDocument(pdf: PdfText, name: string, sizeBytes: number): DocumentModel {
  const { body, bands } = splitHeadersFooters(pdf.pages);
  // The pages whose text was read from a scan: their lines are grouped by the words (decision 165).
  const scannedPages = new Set(pdf.pages.filter((p) => p.readFromScan === true).map((p) => p.number));
  const paragraphs = story(body, pdf.pages.map((p) => p.number), scannedPages);
  // Stage 7 Part C: a page read from a scan gives its words as runs, each with its box and its
  // confidence, and its blocks say so (placement.readFromScan). A digital page is one text, as
  // it always was.
  const readFromScan = new Map(pdf.pages.map((p) => [p.number, p.readFromScan === true]));
  const blocks: Block[] = paragraphs.map((p) => {
    const scanned = readFromScan.get(p.page) === true;
    const inlines: Inline[] = p.pieces
      ? p.pieces.map((piece) => ({
        kind: 'text' as const,
        // A word read with less confidence than the cut-off is left out of the text that is
        // compared (decision 16). It keeps its place in the layout, so it can never split a
        // paragraph: the layout has already been made when the word is dropped.
        text: dropped(piece) ? '' : piece.text,
        format: PLAIN,
        ...(piece.box ? { box: piece.box } : {}),
        ...(piece.confidence === undefined ? {} : { confidence: piece.confidence }),
        ...(dropped(piece) ? { dropped: true as const } : {}),
      }))
      : [{ kind: 'text', text: p.text, format: PLAIN }];
    return { kind: 'paragraph', inlines, placement: { page: p.page, ...(scanned ? { readFromScan: true } : {}) } };
  });
  const band = (kind: 'header' | 'footer') => {
    const found = bands.find((b) => b.kind === kind);
    const hf = found && bandToHeaderFooter(found);
    return hf ? [hf] : [];
  };
  // A page with no text of its own is a picture of paper: it stays a scanned page after it is read.
  const pages: PageInfo[] = pdf.pages.map((p) => ({ number: p.number, size: { width: p.width, height: p.height }, scanned: p.lines.length === 0 || p.readFromScan === true }));
  // Decision 77: what a PDF result does not compare yet. Data only. The pages-without-text flag
  // was removed in Stage 7 Part F: the pages are read from a scan now, so nothing is left out.
  const notCompared: NotCompared[] = [];
  return {
    kind: 'document', format: 'pdf',
    details: { name, sizeBytes, format: 'pdf', pageCount: pdf.pageCount },
    properties: pdf.properties, story: blocks, headers: band('header'), footers: band('footer'), pages, notCompared,
  };
}
