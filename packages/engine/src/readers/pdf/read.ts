// PDF reader, Part C1: opens a PDF safely and reads each page's lines of text
// with their positions (SPEC Stage 4 decisions 65 to 71, docs/STAGE4_PLAN.md).
// Paragraphs, columns, headers and footers come in C2.
//
// - pdf.js (pdfjs-dist 6.4.299, legacy build) runs inside our own worker: importing its
//   worker module sets globalThis.pdfjsWorker, so pdf.js uses its in-thread
//   "fake worker" and never starts a worker of its own. Both are imported only
//   when a PDF is read (PERF-4), so TXT, Markdown and Word never load them.
// - It is opened from the bytes we pass, with nothing ever fetched: no range
//   requests, no streaming, no auto-fetch, no font loading, no wasm, no XFA.
//   Only text is read: no annotations, forms, links, attachments or scripts.
// - Before any page text is read: a password-protected file, a damaged file
//   and a file over the page limit are refused (IN-5).
// - Pages are read one at a time, released after each, and the document is
//   destroyed at the end, whatever happens (PRV-6). Cancel is checked between
//   pages (IN-9).

/// <reference path="./pdfjs-worker.d.ts" />
import { LIMITS } from '../../model/limits.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal, damaged, unsafe } from '../refusal.ts';
import { LoadFailure, noteLoadFailure } from '../../model/load.ts';
import { BULLET_GAP, BULLET_GLYPHS, BULLET_MIN_LINES, BULLET_PRIVATE_USE, BULLET_SIZE, EDGE_TOLERANCE, LINE_SPLIT_GAP, RAISED_REACH, SAME_LINE, SMALL_TEXT, WORD_GAP } from './thresholds.ts';
import { toDocument } from './layout.ts';
import { drawGrey, type CanvasFactory } from './draw.ts';
import { itemsOfWords, OCR_DPI, oneReadingAtATime, wordsOfScannedPage, type GreyImage, type OcrEngine, type OcrWord } from './ocr.ts';
import type { DocumentModel } from '../../model/document.ts';
import type { Box } from '../../model/file.ts';
import type { PDFPageProxy } from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface PdfLine {
  readonly text: string;
  /** Left edge and baseline, in points from the page's bottom left corner, as the page is stored. */
  readonly x: number;
  readonly baseline: number;
  readonly width: number;
  /** Points. */
  readonly fontSize: number;
  /** The largest size of any of its characters, in points; fontSize when absent (decision 76). */
  readonly largestSize?: number;
  /** It started with a bullet, now dropped from its text (decision 88). */
  readonly bullet?: true;
  /**
   * The line's words, one by one, with the space that stands between them (Stage 7 Part C: a
   * scanned page's words, each with its box and its confidence). Absent for a digital page,
   * whose words are one text.
   */
  readonly pieces?: readonly LinePiece[];
}

/** One word of a line: its text (with the space before it, when the line has one) and, for a scanned page, its box and its confidence. */
export interface LinePiece {
  readonly text: string;
  /** Where the word sits on the page, in points, in the page's own coordinates (origin bottom left). */
  readonly box?: Box;
  /** 0 to 1: how sure the reader was. */
  readonly confidence?: number;
}

export interface PdfPageText {
  /** Counted from 1. */
  readonly number: number;
  /** Points. */
  readonly width: number;
  readonly height: number;
  /** The page's /Rotate, in degrees. Kept as it is, never corrected for (decision 70). */
  readonly rotation: number;
  /** Top to bottom; each line left to right. */
  readonly lines: readonly PdfLine[];
  /** The page had no text of its own: its lines were read from a picture of the page (OCR-1). */
  readonly readFromScan?: true;
}

export interface PdfText {
  readonly pageCount: number;
  /** title, author, subject and keywords, trimmed; empty values left out (decisions 41, 59, 71). */
  readonly properties: Readonly<Record<string, string>>;
  readonly pages: readonly PdfPageText[];
}

/** What the loading task looks like to us: enough to prove it is destroyed. */
export interface PdfTask { readonly destroyed: boolean }

export interface ReadPdfOptions {
  readonly signal?: AbortSignal;
  /** For tests: a lower character cap than LIMITS.pdfMaxTextCharacters. */
  readonly maxCharacters?: number;
  /** For tests: the loading task, as soon as it exists. */
  readonly onTask?: (task: PdfTask) => void;
  /** For tests: called after each page's text is read. */
  readonly onPage?: (page: number) => void;
  /**
   * The reading engine for scanned pages (Stage 7 Part C, decision 2): a page with no text at
   * all is drawn at 300 dpi in grey and read, and its words become the page's text. Without
   * an engine, a page with no text is left alone, as it always was.
   */
  readonly ocr?: OcrEngine;
  /**
   * The words of the pages that were read from a scan, by page number (Stage 7 Part C2b: the
   * browser's page workers draw a scanned page and have the pool read it, one page at a time).
   * These words are the page's text, and the page is not drawn or read again.
   */
  readonly scanned?: ReadonlyMap<number, Item[]>;
}

/** Properties from the Info dictionary that count (decision 41). Creator, producer and dates never do. */
const PROPERTIES = { Title: 'title', Author: 'author', Subject: 'subject', Keywords: 'keywords' } as const;

/** Ligatures U+FB00 to U+FB06 as their plain letters (decision 68). */
const LIGATURES: Readonly<Record<string, string>> = {
  'ﬀ': 'ff', 'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬃ': 'ffi', 'ﬄ': 'ffl', 'ﬅ': 'st', 'ﬆ': 'st',
};
export const cleanText = (s: string) => s.replace(/[ﬀ-ﬆ]/g, (c) => LIGATURES[c]!).replace(/­/g, '');

export interface Item {
  text: string; x: number; y: number; width: number; size: number;
  /** pdf.js's name for the item's font within the page ("g_d0_f4"); only told apart, never read. */
  font?: string;
  /** Where the word sits on the page, in points, in the page's own coordinates (origin bottom left): a scanned page's words. */
  box?: Box;
  /** 0 to 1: how sure the reader was (a scanned page's words). */
  confidence?: number;
}

const BULLET_START = new RegExp(`^[${BULLET_GLYPHS.join('')}]\\s+`, 'u');

/** Where lines start with one character, per font and character: the left edges (decision 88). */
export type LetterStarts = ReadonlyMap<string, readonly number[]>;

/** Items on one baseline (within SAME_LINE of the font size), left to right. */
function rowsOf(items: readonly Item[]): Item[][] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: Item[][] = [];
  for (const item of sorted) {
    const row = rows.at(-1);
    const ref = row?.[0];
    if (row && ref && Math.abs(ref.y - item.y) <= SAME_LINE * Math.max(ref.size, item.size)) row.push(item);
    else rows.push([item]);
  }
  for (const row of rows) row.sort((a, b) => a.x - b.x);
  return rows;
}

const startKey = (item: Item) => `${item.font ?? ''}\u0000${item.text.trim()}`;

/**
 * Where each single character, in each font, starts a line on a page (decision
 * 88). Merge a page's tally into the document's with `mergeStarts`.
 */
export function startingLetters(items: readonly Item[]): Map<string, number[]> {
  const starts = new Map<string, number[]>();
  for (const row of rowsOf(items)) {
    const first = row[0]!;
    if ([...first.text.trim()].length !== 1) continue;
    const key = startKey(first);
    starts.set(key, [...(starts.get(key) ?? []), first.x]);
  }
  return starts;
}

export function mergeStarts(into: Map<string, number[]>, page: LetterStarts): void {
  for (const [key, xs] of page) into.set(key, [...(into.get(key) ?? []), ...xs]);
}

/**
 * Whether an item, first on its line, is a bullet before the items `others`
 * (decision 88). A single-character first item is a bullet in one of two ways:
 * - a Unicode or private-use bullet (BULLET_GLYPHS, BULLET_PRIVATE_USE) is one
 *   on its own, in any font, whatever its size or gap;
 * - any letter is one only if ALL hold: its font differs from every other item
 *   on the line; its size is BULLET_SIZE times the line's text size; the gap to
 *   the next item is BULLET_GAP times that size; and the same character in the
 *   same font starts at least BULLET_MIN_LINES lines of the document at its
 *   left edge. pdf.js does not tell us the font's real name, so a font is only
 *   told apart, never named, and ZapfDingbats letters get no special rule.
 */
function isBullet(first: Item, others: readonly Item[], starts: LetterStarts): boolean {
  const mark = first.text.trim();
  if ([...mark].length !== 1 || !others.length) return false;
  if (BULLET_GLYPHS.includes(mark) || BULLET_PRIVATE_USE.includes(mark)) return true;
  const text = mainSize(others);
  const gap = others[0]!.x - (first.x + first.width);
  if (first.font === undefined || others.some((o) => o.font === first.font)) return false;
  if (first.size < BULLET_SIZE[0] * text || first.size > BULLET_SIZE[1] * text) return false;
  if (gap < BULLET_GAP[0] * text || gap > BULLET_GAP[1] * text) return false;
  return (starts.get(startKey(first)) ?? []).filter((x) => Math.abs(x - first.x) <= EDGE_TOLERANCE).length >= BULLET_MIN_LINES;
}

/**
 * A line's font size: the size of most of its characters, not its biggest
 * glyph, so a bigger bullet or a raised marker never changes it (decision 88).
 */
function mainSize(line: readonly Item[]): number {
  const count = new Map<number, number>();
  for (const item of line) count.set(item.size, (count.get(item.size) ?? 0) + item.text.trim().length);
  let best = line[0]!.size;
  for (const [size, n] of count) if (n > count.get(best)! || (n === count.get(best)! && size > best)) best = size;
  return best;
}

/**
 * Groups a page's text items into lines (decision 73).
 * - Items on one baseline (within SAME_LINE of the font size) are one line,
 *   left to right, with a space where the gap is wider than WORD_GAP.
 * - A gap wider than LINE_SPLIT_GAP splits a baseline into separate lines:
 *   they sit side by side in different columns. A bullet and its text are
 *   never split this way (decision 88).
 * - Small raised or lowered text (footnote markers, superscripts) joins the
 *   line it sits on instead of becoming a line of its own.
 */
export function groupLines(items: readonly Item[], starts: LetterStarts = startingLetters(items)): PdfLine[] {
  // Rows: items on one baseline.
  const rows = rowsOf(items);
  // Lines: a row split where the gap is as wide as a column gutter.
  let lines: Item[][] = [];
  for (const row of rows) {
    let line: Item[] = [];
    let end = -Infinity;
    for (const item of row) {
      const bullet = line.length === 1 && isBullet(line[0]!, row.slice(row.indexOf(item)), starts);
      if (line.length && !bullet && item.x - end > LINE_SPLIT_GAP * item.size) { lines.push(line); line = []; end = -Infinity; }
      line.push(item);
      end = Math.max(end, item.x + item.width);
    }
    if (line.length) lines.push(line);
  }
  // Small raised or lowered text joins the nearest line it sits on.
  const sizeOf = (line: Item[]) => Math.max(...line.map((i) => i.size));
  const small = (line: Item[]) => lines.some((other) => other !== line && sizeOf(line) < SMALL_TEXT * sizeOf(other));
  const host = (line: Item[]) => {
    const first = line[0]!;
    const last = line.at(-1)!;
    let best: Item[] | undefined;
    let distance = Infinity;
    for (const other of lines) {
      if (other === line || sizeOf(line) >= SMALL_TEXT * sizeOf(other)) continue;
      const base = other[0]!.y;
      const size = sizeOf(other);
      const left = Math.min(...other.map((i) => i.x)) - size;
      const right = Math.max(...other.map((i) => i.x + i.width)) + size;
      const d = Math.abs(first.y - base);
      if (d <= RAISED_REACH * size && first.x <= right && last.x + last.width >= left && d < distance) { best = other; distance = d; }
    }
    return best;
  };
  for (const line of [...lines]) {
    if (!small(line)) continue;
    const target = host(line);
    if (!target) continue;
    target.push(...line);
    lines = lines.filter((l) => l !== line);
  }
  return lines.map((line): PdfLine => {
    line.sort((a, b) => a.x - b.x);
    // A bullet is dropped from the text, and the line starts where its text starts (decision 88).
    let bullet = isBullet(line[0]!, line.slice(1), starts);
    if (bullet) line = line.slice(1);
    const glyph = BULLET_START.exec(line[0]!.text);
    if (!bullet && glyph && glyph[0].length < line[0]!.text.length) {
      const item = line[0]!;
      const shift = item.width * (glyph[0].length / item.text.length);
      line = [{ ...item, text: item.text.slice(glyph[0].length), x: item.x + shift, width: item.width - shift }, ...line.slice(1)];
      bullet = true;
    }
    const size = mainSize(line);
    const main = line.filter((i) => i.size === size);
    let text = '';
    let end = -Infinity;
    const pieces: LinePiece[] = [];
    for (const item of line) {
      const gap = item.x - end;
      const space = text && gap > WORD_GAP * item.size && !text.endsWith(' ') && !item.text.startsWith(' ') ? ' ' : '';
      if (space) text += space;
      text += item.text;
      pieces.push({
        text: space + item.text,
        ...(item.box ? { box: item.box } : {}),
        ...(item.confidence === undefined ? {} : { confidence: item.confidence }),
      });
      end = Math.max(end, item.x + item.width);
    }
    const first = line[0]!;
    const largestSize = Math.max(size, ...line.filter((i) => i.text.trim()).map((i) => i.size));
    // The words are kept one by one only for a scanned page: a digital page's line is one text.
    const kept = pieces.some((piece) => piece.box) ? pieces : undefined;
    return { text, x: first.x, baseline: (main[0] ?? first).y, width: end - first.x, fontSize: size, largestSize, ...(kept ? { pieces: kept } : {}), ...(bullet ? { bullet: true as const } : {}) };
  }).sort((a, b) => b.baseline - a.baseline || a.x - b.x);
}

/** The error a pdf.js failure becomes. Its exceptions cross the fake worker by name. */
export function refusalFor(error: unknown): unknown {
  if (error instanceof ReadRefusal || (error instanceof Error && error.name === 'AbortError')) return error;
  // A file of ours could not be loaded: the network, not the user's file, is the problem, and the
  // file is not refused (Stage 10 Part B, decision 186).
  if (error instanceof LoadFailure) return error;
  const name = error instanceof Error || (typeof error === 'object' && error !== null) ? (error as { name?: string }).name : undefined;
  if (name === 'PasswordException') return new ReadRefusal(MESSAGES.passwordProtected);
  if (name === 'InvalidPDFException' || name === 'FormatError' || name === 'XRefParseException') return damaged();
  return unsafe();
}

/**
 * Warnings pdf.js prints when it skips data it could not read: a content
 * stream it could not decode, or an object it had to search the whole file for
 * and still could not find. pdf.js then reads the page as empty or partly
 * empty and goes on; DiffDoc refuses the file instead (decision 72). Font
 * fallbacks and other harmless warnings are not on this list.
 */
export const DATA_LOST = /Invalid stream|Indexing all PDF objects|ignoring errors during|FormatError|Bad XRef|XRefEntry|Invalid object ref|Unexpected end/i;

/** Readers listening now: one console.warn patch serves them all, and the last to stop puts the original back. */
const listening = new Set<string[]>();
let original: typeof console.warn | undefined;

/**
 * pdf.js reports skipped data only as warnings, printed with console.warn
 * ("Warning: ..."). While a PDF is read, those lines are taken out of the
 * console and kept; everything else is printed as before.
 */
export function listenForWarnings() {
  const seen: string[] = [];
  if (!listening.size) {
    original = console.warn;
    console.warn = (...args: unknown[]) => {
      const first = args[0];
      if (typeof first === 'string' && first.startsWith('Warning: ')) for (const list of listening) list.push(first);
      else original!.apply(console, args);
    };
  }
  listening.add(seen);
  return {
    take: () => seen.splice(0),
    stop: () => {
      if (!listening.delete(seen) || listening.size) return;
      console.warn = original!;
      original = undefined;
    },
  };
}

/** pdf.js, loaded on first use only (PERF-4). */
export async function loadPdfJs() {
  // The legacy build (decision 65): the same pdf.js with its own polyfills, so the
  // code the tests run is the code browsers run, in Node 22 and in browsers that
  // lack the newest JavaScript (Promise.try, Uint8Array.prototype.toHex).
  // The worker module first: it sets globalThis.pdfjsWorker, so pdf.js runs in this thread.
  try {
    await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
    return await import('pdfjs-dist/legacy/build/pdf.mjs');
  } catch (error) {
    // pdf.js could not be loaded: the network, not the user's file, is the problem
    // (Stage 10 Part B, decision 186).
    noteLoadFailure();
    throw new LoadFailure(`pdf.js could not be loaded: ${error instanceof Error ? error.message : String(error)}`);
  }
}

/** A page's text items with their positions: ligatures and soft hyphens cleaned, empty items left out (decision 68). */
export async function textItems(page: PDFPageProxy): Promise<Item[]> {
  const content = await page.getTextContent({ disableNormalization: true, includeMarkedContent: false });
  const items: Item[] = [];
  for (const raw of content.items) {
    if (!('str' in raw)) continue;
    const text = cleanText(raw.str);
    if (!text.trim()) continue;
    const [a = 0, b = 0, , , e = 0, f = 0] = raw.transform as number[];
    items.push({ text, x: e, y: f, width: raw.width, size: Math.hypot(a, b) || raw.height, font: raw.fontName });
  }
  return items;
}

export async function readPdfText(bytes: Uint8Array, options: ReadPdfOptions = {}): Promise<PdfText> {
  const pdfjs = await loadPdfJs();
  options.signal?.throwIfAborted();
  const warnings = listenForWarnings();
  const task = pdfjs.getDocument({
    data: bytes.slice(), // pdf.js takes ownership of the buffer it is given
    useWasm: false,
    enableXfa: false,
    disableFontFace: true,
    useSystemFonts: false,
    disableRange: true,
    disableStream: true,
    disableAutoFetch: true,
    isOffscreenCanvasSupported: false,
    verbosity: 1, // warnings: how pdf.js says it skipped data (DATA_LOST)
  });
  options.onTask?.(task);
  try {
    const doc = await task.promise;
    // The page limit, before any page is read (IN-5; decision 66).
    if (doc.numPages > LIMITS.documentPages) throw new ReadRefusal(MESSAGES.tooManyPages(doc.numPages));
    const meta = await doc.getMetadata().catch(() => undefined);
    const info = (meta?.info ?? {}) as Record<string, unknown>;
    const properties: Record<string, string> = {};
    for (const [key, name] of Object.entries(PROPERTIES)) {
      const value = info[key];
      if (typeof value === 'string' && value.trim()) properties[name] = value.trim();
    }

    const cap = options.maxCharacters ?? LIMITS.pdfMaxTextCharacters;
    let characters = 0;
    const pages: PdfPageText[] = [];
    const pageItems: Item[][] = [];
    const starts = new Map<string, number[]>();
    warnings.take(); // what pdf.js said while opening the file does not concern any page
    // Stage 7 Part F: the pages with no text of their own (the scanned pages, decision 2). They
    // are found first, so the limit of 50 scanned pages a file (decision 5) can be checked before
    // any page is drawn or read. Their pages are kept open until they are read.
    const scannedPages: number[] = [];
    const scannedProxies = new Map<number, PDFPageProxy>();
    for (let n = 1; n <= doc.numPages; n++) {
      options.signal?.throwIfAborted();
      const page = await doc.getPage(n);
      try {
        const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
        let items = await textItems(page);
        // Never skip a page silently (decision 72): a page pdf.js could not fully read refuses the file.
        if (warnings.take().some((w) => DATA_LOST.test(w))) throw unsafe();
        let readFromScan = false;
        // Decision 2: only a page with no text at all is a scanned page, and only such a page is
        // read. A page with any text of its own is never drawn and never read.
        //
        // Stage 7 Part C2b: in the browser the page was already read by a page worker, which
        // drew the page and had the pool read it. Its words come with the page's fingerprint
        // and are used as they are: the page is not drawn or read again here. Without them
        // (Node, the answer key) the page is drawn and read here, by the engine that is given.
        const scanned = options.scanned?.get(n);
        if (!items.length && scanned) {
          items = scanned;
          readFromScan = true;
        } else if (!items.length) {
          // A scanned page: it is read below, after the limit has been checked.
          scannedPages.push(n);
          scannedProxies.set(n, page);
          pages.push({ number: n, width: x1 - x0, height: y1 - y0, rotation: page.rotate, lines: [] });
          pageItems.push([]);
          options.onPage?.(n);
          continue;
        }
        for (const item of items) {
          characters += item.text.length;
          if (characters > cap) throw unsafe();
        }
        pageItems.push(items);
        mergeStarts(starts, startingLetters(items));
        pages.push({ number: n, width: x1 - x0, height: y1 - y0, rotation: page.rotate, lines: [], ...(readFromScan ? { readFromScan: true as const } : {}) });
        options.onPage?.(n);
      } finally {
        if (!scannedProxies.has(n)) page.cleanup();
      }
    }
    // The limit of 50 scanned pages a file (decision 5): the file is refused before any page is
    // drawn or read, so no page is silently skipped. The wording is the owner's (plan decision 13).
    if (scannedPages.length > LIMITS.scannedPages) {
      throw new ReadRefusal(MESSAGES.tooManyScannedPages(scannedPages.length));
    }
    // The scanned pages are read now: the words of a page read from a picture are its text.
    for (const n of scannedPages) {
      options.signal?.throwIfAborted();
      const page = scannedProxies.get(n)!;
      try {
        const [, y0 = 0, , y1 = 0] = page.view;
        if (options.ocr) {
          const words = await readPageWords(options.ocr, page, doc.canvasFactory as CanvasFactory, pdfjs.AnnotationMode.DISABLE, y1 - y0);
          warnings.take(); // the warnings while drawing are not looked at, as in pages.ts's drawPage
          const items = itemsOfWords(words.words, words.height);
          for (const item of items) {
            characters += item.text.length;
            if (characters > cap) throw unsafe();
          }
          pageItems[n - 1] = items;
          mergeStarts(starts, startingLetters(items));
          pages[n - 1] = { ...pages[n - 1]!, readFromScan: true };
        }
      } finally {
        page.cleanup();
      }
    }
    // Lines are grouped once every page is read: a letter bullet counts by how often it starts a line in the whole document (decision 88).
    return { pageCount: doc.numPages, properties, pages: pages.map((p, i) => ({ ...p, lines: groupLines(pageItems[i]!, starts) })) };
  } catch (error) {
    throw refusalFor(error);
  } finally {
    warnings.stop();
    await task.destroy();
  }
}

/**
 * The words of a scanned page (Stage 7 Part D, decision 21): the page is read as it lies, and
 * when the reader is not sure of it (the median of its words' confidence under UNSURE_MEDIAN), the
 * page is read again turned 90, 180 and 270 degrees, and the reading with the best median
 * wins. The page's own /Rotate is applied first, as it always was. Only a page the reader is
 * unsure of pays for the extra readings.
 */

/** The words of a scanned page, and the height of the picture they were read from (points). */
interface PageWords {
  readonly words: readonly OcrWord[];
  /** The height of the picture the words were read from: the layout turns them over in it. */
  readonly height: number;
}

/**
 * The words of a scanned page, read as it lies and, when the reader is unsure, turned. The
 * words keep the place they have in the picture they were read from: a page read turned is
 * laid out as it was read, upright, and not as the picture is stored.
 */
async function readPageWords(
  ocr: OcrEngine, page: PDFPageProxy, factory: CanvasFactory, annotationMode: number, storedHeight: number,
): Promise<PageWords> {
  return wordsOfScannedPage(
    storedHeight,
    async (turn) => {
      const rotation = turn ? (page.rotate + turn) % 360 : undefined;
      const grey = await drawGrey(page, factory, OCR_DPI, annotationMode, rotation);
      // The height of the picture, in points: the words are turned over in it.
      const height = turn ? page.getViewport({ scale: 1, rotation }).height : storedHeight;
      return { grey, height };
    },
    // One reading at a time (decision 9): the engine's own turn.
    (grey: GreyImage) => oneReadingAtATime(ocr, grey),
  );
}

/** Reads a PDF into the shared language (Part C2): paragraphs in one story, headers, footers, properties. */
export async function readPdf(bytes: Uint8Array, name: string, options: ReadPdfOptions = {}): Promise<DocumentModel> {
  return toDocument(await readPdfText(bytes, options), name, bytes.length);
}
