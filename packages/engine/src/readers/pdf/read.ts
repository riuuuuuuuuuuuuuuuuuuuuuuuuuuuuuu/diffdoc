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
import { BULLET_GAP, BULLET_GLYPHS, LINE_SPLIT_GAP, RAISED_REACH, SAME_LINE, SMALL_TEXT, WORD_GAP } from './thresholds.ts';
import { toDocument } from './layout.ts';
import type { DocumentModel } from '../../model/document.ts';

export interface PdfLine {
  readonly text: string;
  /** Left edge and baseline, in points from the page's bottom left corner, as the page is stored. */
  readonly x: number;
  readonly baseline: number;
  readonly width: number;
  /** Points. */
  readonly fontSize: number;
  /** It started with a bullet, now dropped from its text (decision 88). */
  readonly bullet?: true;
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
}

const BULLET_START = new RegExp(`^[${BULLET_GLYPHS.join('')}]\\s+`, 'u');

/**
 * Whether an item, first on its line, is a bullet before `next` (decision 88):
 * a bullet glyph on its own, or one character in another font than the text
 * after it, set apart from it by at least BULLET_GAP (a ZapfDingbats "l", a
 * Symbol or Wingdings glyph). pdf.js does not tell us the font's real name.
 */
function isBullet(first: Item, next: Item): boolean {
  const mark = first.text.trim();
  if (BULLET_GLYPHS.includes(mark)) return true;
  return [...mark].length === 1 && first.font !== undefined && first.font !== next.font
    && next.x - (first.x + first.width) >= BULLET_GAP * next.size;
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
export function groupLines(items: readonly Item[]): PdfLine[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  // Rows: items on one baseline.
  const rows: Item[][] = [];
  for (const item of sorted) {
    const row = rows.at(-1);
    const ref = row?.[0];
    if (row && ref && Math.abs(ref.y - item.y) <= SAME_LINE * Math.max(ref.size, item.size)) row.push(item);
    else rows.push([item]);
  }
  // Lines: a row split where the gap is as wide as a column gutter.
  let lines: Item[][] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let line: Item[] = [];
    let end = -Infinity;
    for (const item of row) {
      const bullet = line.length === 1 && isBullet(line[0]!, item);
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
    let bullet = line.length > 1 && isBullet(line[0]!, line[1]!);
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
    for (const item of line) {
      const gap = item.x - end;
      if (text && gap > WORD_GAP * item.size && !text.endsWith(' ') && !item.text.startsWith(' ')) text += ' ';
      text += item.text;
      end = Math.max(end, item.x + item.width);
    }
    const first = line[0]!;
    return { text, x: first.x, baseline: (main[0] ?? first).y, width: end - first.x, fontSize: size, ...(bullet ? { bullet: true as const } : {}) };
  }).sort((a, b) => b.baseline - a.baseline || a.x - b.x);
}

/** The error a pdf.js failure becomes. Its exceptions cross the fake worker by name. */
function refusalFor(error: unknown): unknown {
  if (error instanceof ReadRefusal || (error instanceof Error && error.name === 'AbortError')) return error;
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
const DATA_LOST = /Invalid stream|Indexing all PDF objects|ignoring errors during|FormatError|Bad XRef|XRefEntry|Invalid object ref|Unexpected end/i;

/**
 * pdf.js reports skipped data only as warnings, printed with console.warn
 * ("Warning: ..."). While a PDF is read, those lines are taken out of the
 * console and kept; everything else is printed as before.
 */
function listenForWarnings() {
  const original = console.warn;
  const seen: string[] = [];
  console.warn = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === 'string' && first.startsWith('Warning: ')) seen.push(first);
    else original.apply(console, args);
  };
  return { take: () => seen.splice(0), stop: () => { console.warn = original; } };
}

/** pdf.js, loaded on first use only (PERF-4). */
async function loadPdfJs() {
  // The legacy build (decision 65): the same pdf.js with its own polyfills, so the
  // code the tests run is the code browsers run, in Node 22 and in browsers that
  // lack the newest JavaScript (Promise.try, Uint8Array.prototype.toHex).
  // The worker module first: it sets globalThis.pdfjsWorker, so pdf.js runs in this thread.
  await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  return import('pdfjs-dist/legacy/build/pdf.mjs');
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
    warnings.take(); // what pdf.js said while opening the file does not concern any page
    for (let n = 1; n <= doc.numPages; n++) {
      options.signal?.throwIfAborted();
      const page = await doc.getPage(n);
      try {
        const content = await page.getTextContent({ disableNormalization: true, includeMarkedContent: false });
        const items: Item[] = [];
        for (const raw of content.items) {
          if (!('str' in raw)) continue;
          const text = cleanText(raw.str);
          if (!text.trim()) continue;
          characters += text.length;
          if (characters > cap) throw unsafe();
          const [a = 0, b = 0, , , e = 0, f = 0] = raw.transform as number[];
          items.push({ text, x: e, y: f, width: raw.width, size: Math.hypot(a, b) || raw.height, font: raw.fontName });
        }
        // Never skip a page silently (decision 72): a page pdf.js could not fully read refuses the file.
        if (warnings.take().some((w) => DATA_LOST.test(w))) throw unsafe();
        const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
        pages.push({ number: n, width: x1 - x0, height: y1 - y0, rotation: page.rotate, lines: groupLines(items) });
        options.onPage?.(n);
      } finally {
        page.cleanup();
      }
    }
    return { pageCount: doc.numPages, properties, pages };
  } catch (error) {
    throw refusalFor(error);
  } finally {
    warnings.stop();
    await task.destroy();
  }
}

/** Reads a PDF into the shared language (Part C2): paragraphs in one story, headers, footers, properties. */
export async function readPdf(bytes: Uint8Array, name: string, options: ReadPdfOptions = {}): Promise<DocumentModel> {
  return toDocument(await readPdfText(bytes, options), name, bytes.length);
}
