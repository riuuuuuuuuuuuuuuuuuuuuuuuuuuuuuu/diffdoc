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

export interface PdfLine {
  readonly text: string;
  /** Left edge and baseline, in points from the page's bottom left corner, as the page is stored. */
  readonly x: number;
  readonly baseline: number;
  readonly width: number;
  /** Points. */
  readonly fontSize: number;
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

/** Items on one baseline within this share of the font size are one line; gaps wider than this share get a space. */
const SAME_LINE = 0.2;
const WORD_GAP = 0.15;

interface Item { text: string; x: number; y: number; width: number; size: number }

/** Groups a page's text items into lines: same baseline, left to right, a space where the gap is wide. */
export function groupLines(items: readonly Item[]): PdfLine[] {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Item[][] = [];
  for (const item of sorted) {
    const line = lines.at(-1);
    const ref = line?.[0];
    if (line && ref && Math.abs(ref.y - item.y) <= SAME_LINE * Math.max(ref.size, item.size)) line.push(item);
    else lines.push([item]);
  }
  return lines.map((line) => {
    line.sort((a, b) => a.x - b.x);
    let text = '';
    let end = -Infinity;
    for (const item of line) {
      const gap = item.x - end;
      if (text && gap > WORD_GAP * item.size && !text.endsWith(' ') && !item.text.startsWith(' ')) text += ' ';
      text += item.text;
      end = Math.max(end, item.x + item.width);
    }
    const first = line[0]!;
    const size = Math.max(...line.map((i) => i.size));
    return { text, x: first.x, baseline: first.y, width: end - first.x, fontSize: size };
  });
}

/** The error a pdf.js failure becomes. Its exceptions cross the fake worker by name. */
function refusalFor(error: unknown): unknown {
  if (error instanceof ReadRefusal || (error instanceof Error && error.name === 'AbortError')) return error;
  const name = error instanceof Error || (typeof error === 'object' && error !== null) ? (error as { name?: string }).name : undefined;
  if (name === 'PasswordException') return new ReadRefusal(MESSAGES.passwordProtected);
  if (name === 'InvalidPDFException' || name === 'FormatError' || name === 'XRefParseException') return damaged();
  return unsafe();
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
    verbosity: 0,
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
          items.push({ text, x: e, y: f, width: raw.width, size: Math.hypot(a, b) || raw.height });
        }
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
    await task.destroy();
  }
}
