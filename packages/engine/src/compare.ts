// One comparison, start to finish: front desk, readers, comparer.

import { checkFiles, type InputFile } from './intake/intake.ts';
import { readTxt } from './readers/txt/read.ts';
import { readMd } from './readers/md/read.ts';
import { readCode } from './readers/code/read.ts';
import { readDocx } from './readers/docx/read.ts';
import { readOdt } from './readers/odt/read.ts';
import { readRtf } from './readers/rtf/read.ts';
import { readDoc } from './readers/doc/read.ts';
import { readPdf, type Item } from './readers/pdf/read.ts';
import { readPng } from './readers/png/read.ts';
import { readJpg } from './readers/jpg/read.ts';
import { readWebp } from './readers/webp/read.ts';
import { readSvg } from './readers/svg/read.ts';
import { readFacts } from './readers/raster/facts.ts';
import { checkedSize } from './readers/raster/size.ts';
import { swapsSides } from './readers/raster/orientation.ts';
import type { OpenedPicture } from './readers/raster/picture.ts';
import { ReadRefusal } from './readers/refusal.ts';
import type { DocumentModel, Table } from './model/document.ts';
import { compareText, isTextBlock, textOf, type TextBlock } from './compare/text.ts';
import { comparedText } from './compare/headers.ts';
import { cellText, tableText } from './compare/tables.ts';
import { pageCards, pageRows, pairPages, type PagePairing, type PageReadings, type PdfPageMap } from './compare/pages.ts';
import { openPageReader, readPdfPages, type PageEnvironment, type PageFingerprint, type PageReader } from './readers/pdf/pages.ts';
import type { OcrEngine } from './readers/pdf/ocr.ts';
import { pageDrawScale, pagePictureCards, REDRAW_SCALE, type DrawnPair, type PageDrawer } from './compare/pageImages.ts';
import { compareProperties } from './compare/properties.ts';
import { compareSectionLayout } from './compare/sectionLayout.ts';
import { compareHeadersFooters } from './compare/headers.ts';
import { compareDocImages, PictureRefusal } from './compare/docImages.ts';
import { comparePictureFacts } from './compare/picture.ts';
import { compareSvg } from './compare/svg.ts';
import { svgCanvasSize, svgDrawingSize, svgDrawingText, svgMapping } from './compare/svgPictures.ts';
import { compareImagePixels, regroupImagePixels } from './compare/image.ts';
import { groupRepeatedSwaps } from './compare/repeated.ts';
import type { PictureComparison } from './compare/pictures/compare.ts';
import { lettersOf, normalizeText, type CompareOptions } from './compare/options.ts';
import { MESSAGES, type NoticeMessage } from './model/messages.ts';
import type { ComparisonOutcome, ComparisonResult, Refusal } from './model/result.ts';
import { RASTER_FORMATS, type Box, type FileDetails, type FileFormat, type RasterFormat } from './model/file.ts';
import type { ImageModel, PictureDraw, SvgModel } from './model/picture.ts';
import type { ChangeCard } from './model/change.ts';

export interface CompareHooks {
  /** 0 to 1. */
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
  /** Called with both files as read, so the document views need not read them again. */
  readonly onDocuments?: (oldDoc: DocumentModel, newDoc: DocumentModel) => void;
  /**
   * Called with both pictures as read (upright, sRGB, at most 50 megapixels) and their pixel comparison
   * (areas, difference map, frame, and the accepted move in `alignment`, Part D), so the views need not
   * decode, align or compare them again, and can line the pictures up (Part F).
   */
  readonly onPictures?: (oldPicture: ImageModel, newPicture: ImageModel, comparison: PictureComparison) => void;
  /**
   * Called once an image comparison is done, with a function that gives the same result at another sensitivity
   * (Part E, plan 3.12) from the kept difference map: nothing is decoded or aligned again. The function holds
   * both decoded pictures until it is dropped (PRV-6).
   */
  readonly onRegroup?: (regroup: (sensitivity: number) => ComparisonResult) => void;
  /**
   * A PDF pair's page fingerprints, read already (in the browser, by the page workers: Stage 6 Part C2). Without
   * them the pages are read here, one at a time, with `pageEnvironment`.
   */
  readonly pdfPages?: { readonly old: readonly PageFingerprint[]; readonly new: readonly PageFingerprint[] };
  /** Where pdf.js finds its fonts and fallbacks when the pages are read here (Node: pdfjs-assets.node.ts). */
  readonly pageEnvironment?: PageEnvironment;
  /**
   * The reading engine for scanned pages (Stage 7 Part C, decision 2): a PDF page with no text
   * at all is drawn at 300 dpi in grey and read, and its words become the page's text. Without
   * an engine, such a page is left alone, as it always was.
   */
  readonly ocrEngine?: OcrEngine;
  /**
   * A PDF pair with pages to draw (Stage 6 Part E, SPEC decision 145): called before they are drawn, with the result
   * so far (the page cards, the story, headers, footers and properties; no image or Page layout changed card yet,
   * and no "No differences found") and the number of page pairs to draw. The final result comes when they are done.
   */
  readonly onEarlyResult?: (result: ComparisonResult, pairsToDraw: number) => void;
  /** After each page pair is drawn and compared (Part E): how many of them are done. */
  readonly onPagePictures?: (done: number, pairs: number) => void;
  /**
   * A PDF pair's page list and image boxes, for the page views (Part F, SPEC decision 148): called with the page list
   * (no boxes) before the result so far, and again with the boxes indexed by the whole result's changes.
   */
  readonly onPdfPages?: (map: PdfPageMap) => void;
  /**
   * A Word pair's picture step (Stage 6 Part G, decision 149 (o)): called with 0 and the number of picture pairs to
   * decode and compare, then after each. Not called when there are none. The progress fraction goes from 0.2 to 0.3
   * over the step, one step per pair.
   */
  readonly onWordPictures?: (done: number, pairs: number) => void;
  /**
   * Called when the reading of a Markdown file starts and when it stops (SPEC Stage 10
   * decision 188). The parser cannot be interrupted from inside, so the reading is timed from
   * the outside: the page (and the answer key) end the comparison after
   * LIMITS.mdReadSeconds and show MESSAGES.mdTooComplex. Not called for any other format.
   */
  readonly onMarkdownReading?: (state: 'start' | 'end', file: 'old' | 'new') => void;
  /**
   * Called once a document or SVG comparison is done (TXT, MD, Word, PDF, SVG; Stage 8 Part C3, SPEC decision 170),
   * with a function that compares the same two files again with other options from what this comparison read:
   * nothing is read again and no scanned page is read again. The function holds both files as read until it is
   * dropped (PRV-6). Not called for a refusal, nor for images (they have `onRegroup`).
   */
  readonly onRecompare?: (recompare: Recompare) => void;
}

/** What a comparison again from the kept files may report on, beside its result. */
export interface RecompareHooks {
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
  readonly onDocuments?: (oldDoc: DocumentModel, newDoc: DocumentModel) => void;
  readonly onPdfPages?: (map: PdfPageMap) => void;
}

/** The same two files compared again with other options, from what the first comparison read (decision 170). */
export type Recompare = ((options: CompareOptions, hooks?: RecompareHooks) => Promise<ComparisonOutcome>) & {
  /**
   * Whether these options see the two documents the same way as `reference` does: every key the
   * comparison lines up is the same under both. Then a comparison with these options gives the same
   * cards, the switch between them hides nothing, and no second comparison is needed
   * (Stage 10 Part D, decision 190).
   */
  readonly sameAs?: (options: CompareOptions, reference: CompareOptions, name: Switch) => boolean;
};

/** The switches (NAV-7, Stage 8 plan decision 5), in the order the hidden counts list them. */
export const SWITCHES = ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation', 'ignoreFormatting'] as const;
export type Switch = (typeof SWITCHES)[number];

/**
 * For each switch that is on: how many changes come back when only that switch is turned off and the other
 * options stay as they are (SPEC decision 170). The number is the count of change cards of the comparison with
 * that one switch off, less the count of change cards of the comparison with the options as given, and never
 * below 0 (a difference below 0 is reported as 0); a switch that is off has no entry.
 */
export type HiddenCounts = Partial<Record<Switch, number>>;

/**
 * Lets the other messages in: the worker's queue is read between the tasks, so a stop for the
 * comparison again (decision 170 (e)) is seen before the next comparison starts.
 */
const breathe = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * The hidden counts of `options` (decision 170): one more comparison from the kept files for each switch that
 * is on. `shown` is the number of change cards of the comparison with `options` itself. `onProgress` goes from
 * 0 to 1 over the extra comparisons.
 *
 * A text switch whose two option sets see the documents the same way hides nothing (Stage 10 Part D): the
 * comparison with that switch off would give the same cards, so no second comparison is made for it.
 */
export async function hiddenCounts(
  recompare: Recompare, options: CompareOptions, shown: number, hooks: Pick<RecompareHooks, 'signal' | 'onProgress'> = {},
): Promise<HiddenCounts> {
  const on = SWITCHES.filter((s) => options[s] === true);
  const out: HiddenCounts = {};
  for (const [i, name] of on.entries()) {
    const without: Record<string, unknown> = { ...options };
    delete without[name];
    // Stage 10 Part D: the same keys under both option sets mean the same comparison, so the switch
    // hides nothing and the second comparison is not needed. The formatting switch is left out: it
    // changes the cards themselves (the Formatting changed cards), not the keys.
    if (name !== 'ignoreFormatting' && recompare.sameAs?.(without as CompareOptions, options, name)) {
      out[name] = 0;
      continue;
    }
    // The work of the other messages is let in between the comparisons (decision 170 (e)): a stop
    // for this comparison again is seen before the next one starts.
    await breathe();
    hooks.signal?.throwIfAborted();
    const off = await recompare(without as CompareOptions, {
      ...(hooks.signal ? { signal: hooks.signal } : {}),
      onProgress: (f) => hooks.onProgress?.((i + f) / on.length),
    });
    // Never below 0 (decision 170 (b)): a switch never "hides" a negative number of changes.
    if (off.kind === 'result') out[name] = Math.max(0, off.changes.length - shown);
  }
  return out;
}

/** Without a page environment, pdf.js finds no standard fonts: text is read the same, drawings use its fallback font. */
const NO_ASSETS: PageEnvironment = {};

interface PdfPages { readonly old: readonly PageFingerprint[]; readonly new: readonly PageFingerprint[] }

/** A PDF pair's pages, read and paired (SPEC Stage 6 decision 133), or the refusal of the file that could not be read. */
/**
 * What the page pairing needs of the pages of a document (Stage 7 Part D, decision 20): the
 * pages that were read from a scan, and the text they were read from.
 */
function pageReadings(doc: DocumentModel): PageReadings {
  const out = new Map<number, { scanned: boolean; text: string }>();
  for (const page of doc.pages) {
    const text = doc.story.filter(isTextBlock).filter((b) => b.placement.page === page.number).map(textOf).join(' ');
    out.set(page.number, { scanned: page.scanned, text });
  }
  return out;
}

/**
 * A PDF pair's pages: the fingerprints the page workers read, or, without them, read here one at a time. The
 * pairing of the pages depends on the options and is made for each comparison (`compareDocuments`).
 */
async function readPdfPagePair(oldFile: InputFile, newFile: InputFile, hooks: CompareHooks): Promise<PdfPages | Refusal> {
  if (hooks.pdfPages) return hooks.pdfPages;
  const env = hooks.pageEnvironment ?? NO_ASSETS;
  const read = async (file: InputFile, side: 'old' | 'new') => {
    try {
      return await readPdfPages(file.bytes, env, hooks.signal ? { signal: hooks.signal } : {});
    } catch (error) {
      if (error instanceof ReadRefusal) return { kind: 'refused', file: side, message: error.refusal } as const;
      throw error;
    }
  };
  const oldPages = await read(oldFile, 'old');
  if ('kind' in oldPages) return oldPages;
  const newPages = await read(newFile, 'new');
  if ('kind' in newPages) return newPages;
  return { old: oldPages, new: newPages };
}

/**
 * What a document comparison read, kept for comparing the same two files again with other options (Stage 8 Part
 * C3, SPEC decision 170): both files as read (a scanned page's words with them), a PDF pair's pages, and what the
 * pictures showed once they were decoded or drawn, by sensitivity. Nothing in it depends on the switches.
 */
interface ReadDocuments {
  readonly oldFile: InputFile;
  readonly newFile: InputFile;
  readonly oldDoc: DocumentModel;
  readonly newDoc: DocumentModel;
  readonly identical: boolean;
  /** A PDF pair that is not the same bytes: its pages, read once. */
  readonly pages?: PdfPages;
  readonly wordPictures: Map<string, Map<string, boolean>>;
  readonly pagePictures: Map<string, Map<string, DrawnPair>>;
}

/** The kept answers of the pictures at the options' sensitivity. */
function memoFor<T>(memos: Map<string, Map<string, T>>, options: CompareOptions): Map<string, T> {
  const key = String(options.sensitivity ?? '');
  let memo = memos.get(key);
  if (!memo) memos.set(key, (memo = new Map()));
  return memo;
}

/**
 * Whether two option sets see the same two documents the same way (Stage 10 Part D): the comparison
 * with one is the comparison with the other, so the switch between them hides nothing and no second
 * comparison is needed.
 *
 * What the comparison lines up must be the same under both: the story's blocks (by their text), the
 * tables' cells, the headers and the footers, and a PDF pair's pages. For the spacing switch the keys
 * themselves are not compared, but the relation between them is: a table's row separators become
 * spaces, so the keys of a table differ even when the blocks are lined up the same way, and the
 * alignment uses the relation.
 */
function sameUnder(read: ReadDocuments, a: CompareOptions, b: CompareOptions, name: Switch): boolean {
  const oldBlocks = linedUpBlocks(read.oldDoc);
  const newBlocks = linedUpBlocks(read.newDoc);
  const keyOf = (block: TextBlock | Table, options: CompareOptions): string => block.kind === 'table'
    ? normalizeText(tableText(block), options)
    : normalizeText(comparedText(block.inlines), options);
  const letterOf = (block: TextBlock | Table, options: CompareOptions): string => block.kind === 'table'
    ? lettersOf(tableText(block), options)
    : lettersOf(comparedText(block.inlines), options);
  const scanned = readFromScan(read.oldDoc) || readFromScan(read.newDoc);
  if (name === 'ignoreSpacing') {
    // The same blocks are lined up the same way under both.
    if (!sameRelation(oldBlocks.map((x) => keyOf(x, a)), newBlocks.map((x) => keyOf(x, a)),
      oldBlocks.map((x) => keyOf(x, b)), newBlocks.map((x) => keyOf(x, b)))) return false;
    // The letters rule (decision 17): a pair read from a scan is lined up by the letters.
    if (scanned && !sameRelation(oldBlocks.map((x) => letterOf(x, a)), newBlocks.map((x) => letterOf(x, a)),
      oldBlocks.map((x) => letterOf(x, b)), newBlocks.map((x) => letterOf(x, b)))) return false;
  } else {
    // The other switches: the keys themselves, which also carry the word counts the comparer uses.
    for (const block of [...oldBlocks, ...newBlocks]) {
      if (keyOf(block, a) !== keyOf(block, b)) return false;
      if (scanned && letterOf(block, a) !== letterOf(block, b)) return false;
    }
  }
  for (const doc of [read.oldDoc, read.newDoc]) {
    // The tables' cells: the text of the cells, which the table comparer lines up.
    for (const block of doc.story) {
      if (block.kind !== 'table') continue;
      for (const row of block.rows) for (const cell of row.cells) {
        if (normalizeText(cellText(cell), a) !== normalizeText(cellText(cell), b)) return false;
      }
    }
    // The headers and the footers.
    for (const head of [...doc.headers, ...doc.footers]) {
      if (normalizeText(comparedText(head.inlines), a) !== normalizeText(comparedText(head.inlines), b)) return false;
    }
  }
  // A PDF pair's pages: the text of the pages, which the pages are paired by.
  if (read.pages) {
    const readings = { old: pageReadings(read.oldDoc), new: pageReadings(read.newDoc) };
    for (const [side, pages] of [['old', read.pages.old], ['new', read.pages.new]] as const) {
      for (const page of pages) {
        const read_ = readings[side].get(page.number);
        const text = read_?.scanned ? read_.text : page.text;
        if (normalizeText(text, a).trim() !== normalizeText(text, b).trim()) return false;
      }
    }
  }
  return true;
}

/** The blocks the text comparer lines up: the text blocks and the tables, in the order of the story. */
function linedUpBlocks(doc: DocumentModel): (TextBlock | Table)[] {
  return doc.story.filter((block): block is TextBlock | Table => isTextBlock(block) || block.kind === 'table');
}

/**
 * Whether two sets of keys line up the same way: every block on the old side has the same blocks
 * with an equal key on the new side under both.
 */
function sameRelation(aOld: readonly string[], aNew: readonly string[], bOld: readonly string[], bNew: readonly string[]): boolean {
  const index = (keys: readonly string[]): Map<string, number[]> => {
    const map = new Map<string, number[]>();
    keys.forEach((key, at) => { const list = map.get(key); if (list) list.push(at); else map.set(key, [at]); });
    return map;
  };
  const aIndex = index(aNew);
  const bIndex = index(bNew);
  for (const [at, oldKey] of aOld.entries()) {
    const x = aIndex.get(oldKey);
    const y = bIndex.get(bOld[at]!);
    if ((x?.length ?? 0) !== (y?.length ?? 0)) return false;
    for (const [k, value] of (x ?? []).entries()) if (value !== y![k]) return false;
  }
  return true;
}

/**
 * The image cards (Stage 6 Part D) and Page layout changed cards (Part E) of a PDF pair's paired pages. Both files are
 * opened again here only when a page must be drawn, and closed before this returns. `story` holds the cards already
 * found, which stop a page's layout card.
 */
async function pdfPictureCards(
  oldFile: InputFile, newFile: InputFile, paired: { pairing: PagePairing; pages: PdfPages }, story: readonly ChangeCard[],
  options: CompareOptions, hooks: CompareHooks, onPlan: (pairs: number) => void, drawn: Map<string, DrawnPair>,
  onBox?: (card: ChangeCard, side: 'old' | 'new', page: number, box: Box) => void,
): Promise<ChangeCard[] | Refusal> {
  const env = hooks.pageEnvironment ?? NO_ASSETS;
  const readers: Partial<Record<'old' | 'new', Promise<PageReader>>> = {};
  const open = (side: 'old' | 'new') => (readers[side] ??= openPageReader((side === 'old' ? oldFile : newFile).bytes, env));
  let side: 'old' | 'new' = 'old'; // the file being drawn, named if it is refused
  const drawer: PageDrawer = { draw: async (s, page) => { side = s; return (await open(s)).drawCapped(page, REDRAW_SCALE).then((drawn) => drawn.raster); } };
  try {
    return await pagePictureCards(paired.pairing, paired.pages.old, paired.pages.new, async () => drawer, {
      ...(options.sensitivity !== undefined ? { sensitivity: options.sensitivity } : {}),
      checkCancel: () => hooks.signal?.throwIfAborted(),
      otherCards: story,
      onPlan,
      drawn,
      ...(onBox ? { onBox } : {}),
      ...(hooks.onPagePictures ? { onPair: hooks.onPagePictures } : {}),
    });
  } catch (error) {
    if (error instanceof ReadRefusal) return { kind: 'refused', file: side, message: error.refusal };
    throw error;
  } finally {
    await Promise.all(Object.values(readers).map(async (r) => (await r.catch(() => undefined))?.close()));
  }
}

/**
 * The readers built so far, by format.
 */
const DOCUMENT_READERS: Partial<Record<FileFormat, (bytes: Uint8Array, name: string) => DocumentModel>> = {
  txt: readTxt,
  md: readMd,
  docx: readDocx,
  // The code family (Stage 12 Part D): one block per line, so a change names its line.
  code: readCode,
  // Stage 13 Part C: the ODT reader. The front desk still refuses an ODT file (it is on
  // NOT_READABLE_YET until the owner approves the wording), so this reader is reached by the
  // engine's own tests and by nothing on the site yet.
  odt: readOdt,
  // Stage 13 Part D: the RTF reader, our own byte lexer and destination state machine. As for
  // ODT, the front desk still refuses an RTF file, so this reader is reached by the engine's own
  // tests and by nothing on the site yet.
  rtf: readRtf,
  // Stage 13 Part E: the Word 97-2003 reader, our own code on cfb 1.2.2, whose container bounds
  // run before the bytes are given to cfb at all. As for ODT and RTF, the front desk still
  // refuses a DOC file, so this reader is reached by the engine's own tests and by nothing on
  // the site yet.
  doc: readDoc,
};

/** Read a document file into the shared language. Undefined for a format with no reader yet. */
export function readDocument(format: FileFormat, bytes: Uint8Array, name: string): DocumentModel | undefined {
  return DOCUMENT_READERS[format]?.(bytes, name);
}

/** The image readers, by format (Stage 5). On the site since Stage 5 Part E (SPEC decision 116). */
const IMAGE_READERS: Record<RasterFormat, (bytes: Uint8Array) => Promise<OpenedPicture>> = {
  png: async (bytes) => readPng(bytes),
  jpg: readJpg,
  webp: readWebp,
};

const isRaster = (format: FileFormat): format is RasterFormat => (RASTER_FORMATS as readonly string[]).includes(format);

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Read one side, turning a reader's refusal (damaged, unsafe, password) into a refusal of that file. */
/** Readers that read in steps, so they can be cancelled between them (PDF, page by page). */
const ASYNC_READERS: Partial<Record<FileFormat, (bytes: Uint8Array, name: string, signal?: AbortSignal, ocr?: OcrEngine, scanned?: ReadonlyMap<number, Item[]>) => Promise<DocumentModel>>> = {
  pdf: (bytes, name, signal, ocr, scanned) => readPdf(bytes, name, { ...(signal ? { signal } : {}), ...(ocr ? { ocr } : {}), ...(scanned ? { scanned } : {}) }),
};

async function readSide(
  format: FileFormat, file: InputFile, side: 'old' | 'new', signal?: AbortSignal, ocr?: OcrEngine, scanned?: ReadonlyMap<number, Item[]>,
  onMarkdownReading?: (state: 'start' | 'end', file: 'old' | 'new') => void,
): Promise<DocumentModel | Refusal> {
  try {
    const reader = ASYNC_READERS[format];
    // The reading of a Markdown file is timed from the outside (decision 188): the page is
    // told when it starts and when it stops, so it can end the worker after the limit.
    const markdown = format === 'md';
    if (markdown) onMarkdownReading?.('start', side);
    let doc: DocumentModel | undefined;
    try {
      doc = reader ? await reader(file.bytes, file.name, signal, ocr, scanned) : readDocument(format, file.bytes, file.name);
    } finally {
      if (markdown) onMarkdownReading?.('end', side);
    }
    // Pairing (locked decision 6) leaves only formats with a reader here.
    if (!doc) throw new Error(`no reader for ${format}`);
    return doc;
  } catch (error) {
    if (error instanceof ReadRefusal) return { kind: 'refused', file: side, message: error.refusal };
    throw error;
  }
}

/**
 * The words of the pages that were read from a scan (Stage 7 Part C2b): the page workers drew the
 * scanned pages and had the pool read them, one page at a time, and the words are on the page's
 * fingerprint. They are the page's text, so the story has them and the page is not read again.
 */
function scannedWords(pages: readonly PageFingerprint[] | undefined): Map<number, Item[]> {
  const out = new Map<number, Item[]>();
  for (const page of pages ?? []) if (page.scannedItems) out.set(page.number, [...page.scannedItems]);
  return out;
}

/** Whether any of the document's blocks was read from a picture of a page (Stage 7 Part C). */
const readFromScan = (doc: DocumentModel): boolean => doc.story.some((block) => block.placement.readFromScan === true);

export function compareFiles(
  oldFile: InputFile, newFile: InputFile, options: CompareOptions = {}, hooks: CompareHooks = {},
): Promise<ComparisonOutcome> {
  return run(oldFile, newFile, options, hooks);
}

/**
 * The comparison of two documents that are already read, with `options` (Stage 13 Part C).
 *
 * `compareFiles` runs its front desk first, so a pair of a format that is recognised but not
 * readable yet never reaches the comparer. This is the same comparison, from the two documents a
 * reader gave: the ODT reader's own tests reach the comparers this way, and nothing else does.
 * It is not part of the engine's public surface (index.ts does not export it).
 */
export function compareReadDocuments(
  oldFile: InputFile, newFile: InputFile, oldDoc: DocumentModel, newDoc: DocumentModel,
  options: CompareOptions = {}, hooks: CompareHooks = {},
): Promise<ComparisonOutcome> {
  const read: ReadDocuments = {
    oldFile, newFile, oldDoc, newDoc,
    identical: sameBytes(oldFile.bytes, newFile.bytes),
    wordPictures: new Map(), pagePictures: new Map(),
  };
  return compareDocuments(read, options, hooks, (f) => { hooks.signal?.throwIfAborted(); hooks.onProgress?.(f); });
}

async function run(
  oldFile: InputFile, newFile: InputFile, options: CompareOptions, hooks: CompareHooks,
): Promise<ComparisonOutcome> {
  const progress = (f: number) => {
    hooks.signal?.throwIfAborted();
    hooks.onProgress?.(f);
  };
  progress(0);
  const intake = checkFiles(oldFile, newFile);
  if (intake.kind === 'refused') return intake;
  progress(0.05);

  if (isRaster(intake.old) && isRaster(intake.new)) return runImages(oldFile, newFile, intake.old, intake.new, options, hooks, progress);
  if (intake.old === 'svg' && intake.new === 'svg') return runSvg(oldFile, newFile, options, hooks);
  const oldDoc = await readSide(intake.old, oldFile, 'old', hooks.signal, hooks.ocrEngine, scannedWords(hooks.pdfPages?.old), hooks.onMarkdownReading);
  if (oldDoc.kind === 'refused') return oldDoc;
  const newDoc = await readSide(intake.new, newFile, 'new', hooks.signal, hooks.ocrEngine, scannedWords(hooks.pdfPages?.new), hooks.onMarkdownReading);
  if (newDoc.kind === 'refused') return newDoc;
  // The same bytes are the same pages: nothing to read.
  const identical = sameBytes(oldFile.bytes, newFile.bytes);
  let pages: PdfPages | undefined;
  if (intake.old === 'pdf' && intake.new === 'pdf' && !identical) {
    const readPages = await readPdfPagePair(oldFile, newFile, hooks);
    if ('kind' in readPages) return readPages;
    pages = readPages;
  }
  const read: ReadDocuments = {
    oldFile, newFile, oldDoc, newDoc, identical, ...(pages ? { pages } : {}), wordPictures: new Map(), pagePictures: new Map(),
  };
  const outcome = await compareDocuments(read, options, hooks, progress);
  // Decision 170: the files as read are kept for comparing them again with other options, nothing read again.
  if (outcome.kind === 'result' && hooks.onRecompare) {
    const env = hooks.pageEnvironment;
    const recompare = Object.assign(
      (again: CompareOptions, more: RecompareHooks = {}) => compareDocuments(
        read, again, { ...more, ...(env ? { pageEnvironment: env } : {}) },
        (f) => { more.signal?.throwIfAborted(); more.onProgress?.(f); },
      ),
      // Stage 10 Part D: two option sets that see the documents the same way give the same comparison.
      { sameAs: (options: CompareOptions, reference: CompareOptions, name: Switch) => sameUnder(read, options, reference, name) },
    );
    hooks.onRecompare(recompare);
  }
  return outcome;
}

/**
 * The comparison of two documents already read, with `options`: the first comparison, and every comparison again
 * from the kept files (decision 170). Everything here depends only on what was read and on the options.
 */
async function compareDocuments(
  read: ReadDocuments, options: CompareOptions, hooks: CompareHooks, progress: (fraction: number) => void,
): Promise<ComparisonOutcome> {
  const { oldFile, newFile, oldDoc, newDoc, identical } = read;
  // PDF pages are paired first (Stage 6 Part C2): an added, removed or moved page is one card.
  const paired = read.pages
    ? { pairing: pairPages(read.pages.old, read.pages.new, options, { old: pageReadings(oldDoc), new: pageReadings(newDoc) }), pages: read.pages }
    : undefined;
  const pairing = paired?.pairing;
  hooks.onDocuments?.(oldDoc, newDoc);
  progress(0.2);

  // Word pictures (Stage 6 Part G, decision 149): the same bytes are never decoded, so identical files cost nothing.
  let wordPictures: Awaited<ReturnType<typeof compareDocImages>> = { story: [], bands: [] };
  try {
    wordPictures = await compareDocImages(oldDoc, newDoc, options, {
      checkCancel: () => hooks.signal?.throwIfAborted(),
      known: memoFor(read.wordPictures, options),
      onPair: (done, pairs) => {
        progress((2 * pairs + done) / (10 * pairs)); // 0.2 to 0.3, exactly 0.3 at the end
        hooks.onWordPictures?.(done, pairs);
      },
    });
  } catch (error) {
    if (error instanceof PictureRefusal) return { kind: 'refused', file: error.side, message: error.refusal };
    throw error;
  }
  progress(0.3);

  // Whole-file property changes come first, then headers and footers (their pictures after their text), then pages,
  // then the story in reading order, with a PDF's image and Page layout changed cards among it by page (Stage 6
  // Parts D and E) and a Word file's picture cards in story order (Part G).
  const story = compareText(oldDoc, newDoc, options, (f) => progress(0.3 + 0.6 * f), undefined, pairing, wordPictures.story, hooks.signal);
  const before = [
    ...compareProperties(oldDoc, newDoc),
    ...compareSectionLayout(oldDoc, newDoc),
    ...compareHeadersFooters(oldDoc, newDoc, options),
    ...wordPictures.bands,
    ...(pairing ? pageCards(pairing, oldDoc.story, newDoc.story) : []),
  ];
  // Decisions 64 and 77: what either file has that is not compared. Never a change, never counted.
  const notCompared = new Set([...(oldDoc.notCompared ?? []), ...(newDoc.notCompared ?? [])]);
  // PDF only, for now: the flags themselves, kept as data for the Stage 9 exports (the notices are the words).
  const pdfFlags = [...notCompared].filter((f) => f.startsWith('pdf'));
  /** `checked`: every card is in; only then may it say "No differences found." */
  const resultFor = (changes: ChangeCard[], checked: boolean): ComparisonResult => {
    const notices: NoticeMessage[] = [];
    if (identical) notices.push(MESSAGES.identical);
    else {
      if (changes.length === 0 && checked) notices.push(MESSAGES.noDifferences);
      if (notCompared.has('notes')) notices.push(MESSAGES.wordNotesNotCompared);
      // Stage 7 Part C: a file whose text was read from a picture of its pages is a scan.
      if (readFromScan(oldDoc) || readFromScan(newDoc)) notices.push(MESSAGES.scanned);
    }
    return {
      kind: 'result',
      // The repeated-replacement group (Stage 8 Part C, decision 167): a last pass over the cards.
      changes: groupRepeatedSwaps(changes, options),
      fileDetails: { old: oldDoc.details, new: newDoc.details }, notices,
      ...(pdfFlags.length && !identical ? { notCompared: pdfFlags } : {}),
    };
  };
  // Decision 145: the page cards (and everything else found so far) are shown before the pages are drawn.
  const early = (pairs: number) => { if (pairs > 0) hooks.onEarlyResult?.(resultFor([...before, ...story], false), pairs); };
  const isPdf = oldDoc.format === 'pdf' && newDoc.format === 'pdf';
  const rows = isPdf ? pageRows(pairing, oldDoc.details.pageCount ?? 0, newDoc.details.pageCount ?? 0) : [];
  if (isPdf) hooks.onPdfPages?.({ rows, boxes: [] });
  const boxes = new Map<ChangeCard, { side: 'old' | 'new'; page: number; box: Box }[]>();
  const pictures = paired
    ? await pdfPictureCards(oldFile, newFile, paired, story, options, hooks, early, memoFor(read.pagePictures, options), (card, side, page, box) => boxes.set(card, [...(boxes.get(card) ?? []), { side, page, box }]))
    : [];
  if ('kind' in pictures) return pictures;
  progress(1);
  const changes = [...before, ...byPage(story, pictures)];
  if (isPdf) {
    hooks.onPdfPages?.({
      rows,
      boxes: changes.flatMap((card, index) => {
        // The boxes are in the drawing's pixels: a big page is drawn smaller (Stage 10 Part E2), so
        // the scale is the page's own.
        return (boxes.get(card) ?? []).map(({ side, page, box: b }) => {
          const pages = side === 'old' ? paired?.pages.old : paired?.pages.new;
          const fingerprint = pages?.[page - 1];
          const s = fingerprint ? pageDrawScale(fingerprint, REDRAW_SCALE) : REDRAW_SCALE;
          return { card: index, side, page, box: { x: b.x * s, y: b.y * s, width: b.width * s, height: b.height * s } };
        });
      }),
    });
  }
  return resultFor(changes, true);
}

/**
 * Image and Page layout changed cards put among the story's cards: each before the first story card on a later page.
 * A story card located otherwise keeps its place.
 */
function byPage(story: readonly ChangeCard[], images: readonly ChangeCard[]): ChangeCard[] {
  if (!images.length) return [...story];
  const pageOf = (card: ChangeCard) => (card.location.kind === 'page' ? card.location.page : undefined);
  const out: ChangeCard[] = [];
  let next = 0;
  for (const card of story) {
    const page = pageOf(card);
    while (page !== undefined && next < images.length && pageOf(images[next]!)! < page) out.push(images[next++]!);
    out.push(card);
  }
  return [...out, ...images.slice(next)];
}

/**
 * An SVG pair (Stage 6 Part J and Part K): both files are read and cleaned, and the
 * insides of the two files are compared (SVG-2, decision 152): Element added,
 * removed, changed and moved, and Text changed. The result carries the source view
 * (VIEW-11, decision 154) and the drawing the page has to make (decision 137); the
 * areas come back in a second step (Part K1, decision 153). A file that cannot be
 * opened safely is refused with its message.
 */
function runSvg(oldFile: InputFile, newFile: InputFile, options: CompareOptions, hooks: CompareHooks): ComparisonOutcome {
  const read = (file: InputFile, side: 'old' | 'new'): SvgModel | Refusal => {
    try {
      return readSvg(file.bytes, file.name);
    } catch (error) {
      if (error instanceof ReadRefusal) return { kind: 'refused', file: side, message: error.refusal };
      throw error;
    }
  };
  const oldSvg = read(oldFile, 'old');
  if (oldSvg.kind === 'refused') return oldSvg;
  const newSvg = read(newFile, 'new');
  if (newSvg.kind === 'refused') return newSvg;
  const identical = sameBytes(oldFile.bytes, newFile.bytes);
  const outcome = compareSvgFiles(oldSvg, newSvg, identical, options, hooks.signal);
  // Decision 170: the two cleaned files are kept for comparing them again with other options.
  hooks.onRecompare?.(async (again, more = {}) => {
    more.signal?.throwIfAborted();
    more.onProgress?.(0);
    const next = compareSvgFiles(oldSvg, newSvg, identical, again, more.signal);
    more.onProgress?.(1);
    return next;
  });
  return outcome;
}

/** Two SVG files already read and cleaned, compared with `options` (the first comparison, and every one again). */
function compareSvgFiles(
  oldSvg: SvgModel, newSvg: SvgModel, identical: boolean, options: CompareOptions, signal: AbortSignal | undefined,
): ComparisonResult {
  const compared = identical ? undefined : compareSvg(oldSvg, newSvg, options, () => signal?.throwIfAborted());
  // The repeated-replacement group (Stage 8 Part C, decision 167), as in every other format.
  const changes = compared ? groupRepeatedSwaps(compared.cards, options) : [];
  const notices: NoticeMessage[] = [];
  if (identical) notices.push(MESSAGES.identical);
  else if (changes.length === 0) notices.push(MESSAGES.noDifferences);
  // The drawing (Stage 6 Part K, decision 137): both sides at the size decision 8 sets, the old file's
  // canvas, so the two pictures are the same size and the comparison is a plain pixel comparison.
  const size = svgDrawingSize(svgCanvasSize(oldSvg.root));
  const pictureDraw: PictureDraw = {
    old: svgDrawingText(oldSvg.cleaned, size),
    new: svgDrawingText(newSvg.cleaned, size),
    size,
    oldMapping: svgMapping(oldSvg.root, size),
    newMapping: svgMapping(newSvg.root, size),
  };
  return {
    kind: 'result', changes,
    fileDetails: { old: oldSvg.details, new: newSvg.details },
    notices,
    // The source view (VIEW-11): the two files' elements, with the changed ones marked.
    ...(compared ? { svgSource: compared.source } : {}),
    ...(identical ? {} : { pictureDraw }),
  };
}

/** Read one picture: its pixels and the facts the file states. A reader's refusal is a refusal of that file. */
async function readPicture(format: RasterFormat, file: InputFile, side: 'old' | 'new'): Promise<{ picture: ImageModel; animated: boolean } | Refusal> {
  try {
    const opened = await IMAGE_READERS[format](file.bytes);
    const facts = readFacts(file.bytes, format);
    const details: FileDetails = {
      name: file.name, sizeBytes: file.bytes.length, format, dimensions: opened.size,
      ...(facts.resolution ? { resolution: facts.resolution } : {}),
    };
    const picture: ImageModel = {
      kind: 'image', format, details, pixels: opened.pixels, metadata: facts.metadata,
      ...(opened.reducedFrom ? { reducedFrom: opened.reducedFrom } : {}),
    };
    return { picture, animated: opened.animated };
  } catch (error) {
    if (error instanceof ReadRefusal) return { kind: 'refused', file: side, message: error.refusal };
    throw error;
  }
}

/** File details for a picture that is not decoded: the header size, turned by the orientation tag. */
function headerDetails(format: RasterFormat, file: InputFile): FileDetails {
  const stored = checkedSize(file.bytes, format);
  const facts = readFacts(file.bytes, format);
  return {
    name: file.name, sizeBytes: file.bytes.length, format,
    dimensions: swapsSides(facts.orientation) ? { width: stored.height, height: stored.width } : stored,
    ...(facts.resolution ? { resolution: facts.resolution } : {}),
  };
}

/** Two pictures: what the files say about themselves (format, size, resolution, metadata), then their pixels. */
async function runImages(
  oldFile: InputFile, newFile: InputFile, oldFormat: RasterFormat, newFormat: RasterFormat,
  options: CompareOptions, hooks: CompareHooks, progress: (fraction: number) => void,
): Promise<ComparisonOutcome> {
  if (sameBytes(oldFile.bytes, newFile.bytes)) {
    // Nothing to decode: the same bytes are the same picture.
    try {
      const [oldDetails, newDetails] = [headerDetails(oldFormat, oldFile), headerDetails(newFormat, newFile)];
      return { kind: 'result', changes: [], fileDetails: { old: oldDetails, new: newDetails }, notices: [MESSAGES.identical] };
    } catch (error) {
      if (error instanceof ReadRefusal) return { kind: 'refused', file: 'both', message: error.refusal };
      throw error;
    }
  }
  const oldRead = await readPicture(oldFormat, oldFile, 'old');
  if ('kind' in oldRead) return oldRead;
  progress(0.3);
  const newRead = await readPicture(newFormat, newFile, 'new');
  if ('kind' in newRead) return newRead;
  progress(0.55);

  // Whole-file cards first, then the areas in their numbered order.
  const { cards: areas, comparison } = compareImagePixels(oldRead.picture, newRead.picture, () => hooks.signal?.throwIfAborted(), options.sensitivity);
  progress(0.95);
  hooks.onPictures?.(oldRead.picture, newRead.picture, comparison);
  const facts = comparePictureFacts(oldRead.picture, newRead.picture);
  const resultFor = (areaCards: ChangeCard[], findings: number): ComparisonResult => {
    const changes = [...facts, ...areaCards];
    const notices: NoticeMessage[] = [];
    // Only a pixel comparison that found nothing, and no file fact, may say so.
    if (findings === 0 && changes.length === 0) notices.push(MESSAGES.noDifferences);
    if (oldRead.animated || newRead.animated) notices.push(MESSAGES.animatedFirstFrame);
    if (oldRead.picture.reducedFrom || newRead.picture.reducedFrom) notices.push(MESSAGES.reducedSize);
    return { kind: 'result', changes, fileDetails: { old: oldRead.picture.details, new: newRead.picture.details }, notices };
  };
  if (hooks.onRegroup) {
    hooks.onRegroup((sensitivity) => {
      const next = regroupImagePixels(oldRead.picture, newRead.picture, comparison, Math.min(1, Math.max(0, sensitivity)));
      return resultFor(next.cards, next.comparison.findings.length);
    });
  }
  return resultFor(areas, comparison.findings.length);
}
