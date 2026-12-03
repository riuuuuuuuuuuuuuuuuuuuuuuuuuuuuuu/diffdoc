// What the PNG export draws (Stage 9 Part D, plan decision 6), made from the views the result
// already has, so the export cannot disagree with the screen:
//
// - an image pair or an SVG's two drawings: the old and the new side by side with the numbered boxes
//   as on screen, and the key of the changes under them;
// - a PDF: the page pairs of the changes the text views cannot show (the same set the HTML export
//   draws, decision 15 (a)), and the other changes as the changed places;
// - TXT, MD and Word: the changed places side by side, the old words struck through in red and the
//   new words highlighted in green.
//
// The pictures are not drawn here: they are handed over as sources (a blob URL of the user's file,
// the pixels of a page, the cleaned text of an SVG), and the drawing makes them (png.ts).
import { MESSAGES, type AreaCard, type ChangeCard, type Raster, type Size, type ViewBand, type ViewParagraph, type ViewRow, type ViewTable, type ViewTableRow, type WordPart } from '@diffdoc/engine';
import type { PictureBox, PictureSource } from '../PictureView.tsx';
import type { Shown } from '../Result.tsx';
import { cardPage, drawPagePair, isPageOnly, rowBoxes, rowName, rowOf } from '../pdfPages.ts';
import { shortText, shortWords } from '../shortLine.ts';
import { svgAreaBoxes } from '../svgViews.ts';
import { tableRowWords } from '../cardText.ts';
import type { ExportChange, ExportModel } from './model.ts';
import { PNG_COLUMN, pngPictureSize, type PngBox, type PngKeyRow, type PngPair, type PngPictureSide, type PngRow, type PngTextPart } from './pngLayout.ts';

type Row = ViewRow | ViewTable | ViewBand;

/** One picture to draw: where its pixels come from. */
export interface PngSource {
  readonly id: string;
  readonly size: Size;
  /** A blob URL of the user's own file. */
  readonly url?: string;
  /** The pixels of a drawn page. */
  readonly raster?: Raster;
  /** The cleaned text of an SVG (never the user's file). */
  readonly text?: string;
}

/** What the PNG export draws. */
export interface PngViews {
  /** The pairs of pictures: an image pair, an SVG's drawings, a PDF's page pairs. */
  readonly pairs: readonly PngPair[];
  /** The changes shown as boxes, in list order: the key under the pictures. */
  readonly key: readonly PngKeyRow[];
  /** The changes shown as words, in list order. */
  readonly rows: readonly PngRow[];
  /** The pictures to draw. */
  readonly sources: readonly PngSource[];
  /** How many changes the export holds in all. */
  readonly total: number;
}

/** How much of the picture the pairs of pictures may take: the rest is for the changed places. */
const PICTURE_BUDGET = 5000;

/** The boxes of one side of a pair, as the screen draws them. */
const boxesOf = (boxes: readonly PictureBox[], side: 'old' | 'new'): PngBox[] =>
  boxes.filter((b) => b.side === side).map((b) => ({ number: b.number, type: b.type, box: b.box }));

/**
 * The pieces of a line of words: the words both files have, the old ones and the new ones.
 *
 * A very long line is drawn shorter, around its change, with the SAME cut as the screen
 * (Stage 12 Part J, round 4, the owner's answer 12.34): the same function, never a second copy
 * of the rules.
 */
export function partsOfWords(words: readonly WordPart[], side: 'old' | 'new'): PngTextPart[] {
  return shortWords(words).words.flatMap<PngTextPart>((w) => {
    if (w.op === 'same') return [{ text: w.text, op: 'same' as const }];
    if (w.op === 'removed') return side === 'old' ? [{ text: w.text, op: 'old' as const }] : [];
    return side === 'new' ? [{ text: w.text, op: 'new' as const }] : [];
  });
}

/**
 * The pieces of a changed place: the words both files have, the old ones and the new ones. A
 * place with no words (a block added or removed as a whole) is cut the same way.
 */
export function partsOf(paragraph: ViewParagraph, side: 'old' | 'new'): PngTextPart[] {
  if (paragraph.words?.length) return partsOfWords(paragraph.words, side);
  const text = shortText(paragraph.text, undefined).text;
  if (paragraph.mark === 'removed' || paragraph.mark === 'movedFrom') return [{ text, op: 'old' }];
  if (paragraph.mark === 'added' || paragraph.mark === 'movedTo') return [{ text, op: 'new' }];
  return [{ text, op: 'same' }];
}

/** The note about a changed place: a move's other place, or a change of spacing only. */
function tagOf(paragraph: ViewParagraph | undefined): string | undefined {
  if (!paragraph) return undefined;
  if (paragraph.mark === 'movedFrom') return `Moved to ${paragraph.otherPlace ?? `Line ${paragraph.otherLine ?? 0}`}`;
  if (paragraph.mark === 'movedTo') return `Moved from ${paragraph.otherPlace ?? `Line ${paragraph.otherLine ?? 0}`}`;
  const changed = (paragraph.words ?? []).filter((w) => w.op !== 'same');
  if (changed.length && changed.every((w) => w.text.length > 0 && w.text.trim() === '')) return MESSAGES.spacingChanged;
  return undefined;
}

/**
 * The cells of a table row, as one line of words. The cells are separated by " | " (the Text View's
 * way, and the one place that joins them: cardText.ts), so a row never reads as one number.
 */
function cellsOf(row: ViewTableRow, side: 'old' | 'new'): PngTextPart[] {
  return partsOfWords(tableRowWords(row.cells), side);
}

/**
 * The note about a moved place (Stage 12 Part K, round 2, the owner's answer of 2026-12-03,
 * 12.40): the old place says where it went and the new place says where it came from, in the
 * screen's own words.
 *
 * The words are the engine's own messages (`MESSAGES.svgMovedTo` and `MESSAGES.svgMovedFrom`, the
 * ones that carry "Moved to Line N" and "Moved from Line N"; they were written for the SVG's
 * source view, which was the first place the words were needed). The engine does not change in this
 * part, so the export uses the messages that carry the words rather than writing new ones.
 */
export function movedTagOf(paragraph: ViewParagraph | undefined): string | undefined {
  if (!paragraph) return undefined;
  if (paragraph.mark === 'movedFrom') return MESSAGES.svgMovedTo(paragraph.otherPlace ?? `Line ${paragraph.otherLine ?? 0}`);
  if (paragraph.mark === 'movedTo') return MESSAGES.svgMovedFrom(paragraph.otherPlace ?? `Line ${paragraph.otherLine ?? 0}`);
  return undefined;
}

/** Where a change is in the view: the old side, the new side and the notes about them. */
export interface PngPlace {
  readonly old?: PngTextPart[];
  readonly new?: PngTextPart[];
  /** A note about the place, above both sides ("Spacing changed"). */
  readonly tag?: string;
  /** The old side's note ("Moved to Line 30"), the screen's own words (12.40). */
  readonly oldTag?: string;
  /** The new side's note ("Moved from Line 30"), the screen's own words (12.40). */
  readonly newTag?: string;
}

/**
 * Where a change is in the view: the old side, the new side and the note about the place.
 *
 * A moved card is in two rows of the view: the old place (the row the paragraph left) and the new
 * place (the row it came to). Both are drawn, the way the screen's Side by Side draws them (the
 * owner's answer of 2026-12-03, 12.40).
 */
export function placeOf(rows: readonly Row[], index: number): PngPlace | undefined {
  let oldPlace: PngPlace | undefined;
  let newPlace: PngPlace | undefined;
  for (const row of rows) {
    if (row.kind === 'table') {
      for (const pair of row.rows) {
        const oldRow = pair.kind === 'new' ? undefined : pair.old;
        const newRow = pair.kind === 'old' ? undefined : pair.new;
        if (oldRow && oldRow.changes.includes(index)) {
          return { old: cellsOf(oldRow, 'old'), ...(newRow ? { new: cellsOf(newRow, 'new') } : {}), ...(tagOf(undefined) ? { tag: tagOf(undefined)! } : {}) };
        }
        if (newRow && newRow.changes.includes(index)) {
          return { ...(oldRow ? { old: cellsOf(oldRow, 'old') } : {}), new: cellsOf(newRow, 'new') };
        }
      }
      continue;
    }
    if (row.kind === 'band') {
      if (row.old?.changes.includes(index)) return { old: partsOf(row.old, 'old'), ...(row.new ? { new: partsOf(row.new, 'new') } : {}), ...(tagOf(row.old) ? { tag: tagOf(row.old)! } : {}) };
      if (row.new?.changes.includes(index)) return { ...(row.old ? { old: partsOf(row.old, 'old') } : {}), new: partsOf(row.new, 'new'), ...(tagOf(row.new) ? { tag: tagOf(row.new)! } : {}) };
      continue;
    }
    if (row.kind === 'old') {
      if (!row.old.changes.includes(index)) continue;
      const moved = movedTagOf(row.old);
      if (moved) { oldPlace = { old: partsOf(row.old, 'old'), oldTag: moved }; continue; }
      return { old: partsOf(row.old, 'old'), ...(tagOf(row.old) ? { tag: tagOf(row.old)! } : {}) };
    }
    if (row.kind === 'new') {
      if (!row.new.changes.includes(index)) continue;
      const moved = movedTagOf(row.new);
      if (moved) { newPlace = { new: partsOf(row.new, 'new'), newTag: moved }; continue; }
      return { new: partsOf(row.new, 'new'), ...(tagOf(row.new) ? { tag: tagOf(row.new)! } : {}) };
    }
    if (row.old.changes.includes(index) || row.new.changes.includes(index)) {
      // A changed paragraph carries its words on the new side and, when the view lined the two
      // halves up, on the old side too: both sides are drawn, the old words struck and the new
      // words highlighted.
      const old = row.old.changes.includes(index);
      const tag = tagOf(old ? row.old : row.new);
      return {
        old: partsOf(row.old, 'old'),
        new: partsOf(row.new, 'new'),
        ...(tag ? { tag } : {}),
      };
    }
  }
  // A moved card: the old place and the new place, each with its own note (12.40).
  if (oldPlace || newPlace) return { ...oldPlace, ...newPlace };
  return undefined;
}

/** The key row of a change: the symbol, the label and the location, and the number on its box. */
function keyRow(change: ExportChange, number?: number): PngKeyRow {
  return { ...(number !== undefined ? { number } : {}), symbol: change.symbol, type: change.type, label: change.label, where: change.where };
}

/** What the PNG export needs from the result on screen. */
export interface PngViewsInput {
  readonly shown: Shown;
  /** The export model: the changes the export holds, in list order. */
  readonly model: ExportModel;
  /** The list order of the export: the k-th change of the model is the change at this index of the result. */
  readonly order: readonly number[];
  /** An image result's two pictures. */
  readonly pictures?: PictureSources | undefined;
  /** An image result's numbered boxes, as the picture views draw them. */
  readonly imageBoxes?: readonly PictureBox[] | undefined;
  /** An SVG result's picture areas and its plain-words line. */
  readonly svg?: { readonly areas: readonly AreaCard[]; readonly note: string } | undefined;
  /** A PDF pair: the Files the user chose, from which a page is drawn. */
  readonly pdfFiles?: { readonly old: File; readonly new: File } | undefined;
  /** Whether the export was asked to stop: no page is drawn any more (plan decision 10). */
  readonly cancelled?: (() => boolean) | undefined;
}

/** The two picture sources of an image result. */
export interface PictureSources {
  readonly old: PictureSource;
  readonly new: PictureSource;
}

/** The source of a picture: a blob URL of the user's file, or the pixels of it. */
function sourceOf(id: string, source: PictureSource): PngSource {
  return source.raster
    ? { id, size: source.size, raster: source.raster }
    : { id, size: source.size, url: source.url };
}

/** What the PNG export draws, from the result on screen. */
export async function pngViews(input: PngViewsInput): Promise<PngViews> {
  const { shown, model, order } = input;
  const pairs: PngPair[] = [];
  const sources: PngSource[] = [];
  const key: PngKeyRow[] = [];
  const rows: PngRow[] = [];
  // The change of the result behind the k-th change of the model.
  const cardAt = (k: number): ChangeCard | undefined => shown.changes[order[k]!];

  // An image pair: the two pictures with the numbered boxes, and the key of every change.
  if (input.pictures) {
    const old = sourceOf('old', input.pictures.old);
    const newer = sourceOf('new', input.pictures.new);
    sources.push(old, newer);
    const oldSide: PngPictureSide = { id: old.id, label: 'Old Version', size: old.size, boxes: boxesOf(input.imageBoxes ?? [], 'old') };
    const newSide: PngPictureSide = { id: newer.id, label: 'New Version', size: newer.size, boxes: boxesOf(input.imageBoxes ?? [], 'new') };
    pairs.push({ title: 'Pictures', old: oldSide, new: newSide });
    model.changes.forEach((change, k) => {
      const card = cardAt(k);
      const area = card && card.location.kind === 'area' ? card.location.area : undefined;
      key.push(keyRow(change, area));
    });
    return { pairs, key, rows, sources, total: model.changes.length };
  }

  // An SVG pair: the two cleaned drawings with the picture areas (never counted, SPEC 3.9), and the
  // key of the changes the source comparison found.
  const draw = shown.pictureDraw;
  if (draw && input.svg) {
    sources.push({ id: 'old', size: draw.size, text: draw.old }, { id: 'new', size: draw.size, text: draw.new });
    const areas = svgAreaBoxes(input.svg.areas, draw);
    pairs.push({
      title: 'Drawings',
      old: { id: 'old', label: 'Old Version', size: draw.size, boxes: boxesOf(areas, 'old') },
      new: { id: 'new', label: 'New Version', size: draw.size, boxes: boxesOf(areas, 'new') },
      note: input.svg.note,
    });
    for (const change of model.changes) key.push(keyRow(change));
    return { pairs, key, rows, sources, total: model.changes.length };
  }

  // A PDF: the page pairs of the changes the text views cannot show, and the other changes as the
  // changed places. The pairs take at most a part of the picture; the rest of the changes are the
  // changed places, and what does not fit is cut with the cut-off line.
  const viewRows = (shown.view?.rows ?? []) as readonly Row[];
  const pageOnly = new Set<number>();
  model.changes.forEach((_change, k) => {
    const card = cardAt(k);
    if (card && isPageOnly(card)) pageOnly.add(k);
  });
  if (input.pdfFiles && shown.pdfPages?.rows.length) {
    const pageRows = shown.pdfPages.rows;
    let height = 0;
    for (const k of [...pageOnly]) {
      if (input.cancelled?.()) break;
      const index = order[k]!;
      const card = cardAt(k)!;
      const at = cardPage(card, index, shown);
      const row = at ? rowOf(pageRows, at) : -1;
      if (row < 0) continue;
      const drawn = await drawPagePair(input.pdfFiles, pageRows[row]!);
      if (!drawn) continue;
      const size = drawn.new ?? drawn.old;
      if (!size) continue;
      const drawnSize = pngPictureSize(size, PNG_COLUMN);
      if (height + drawnSize.height + 120 > PICTURE_BUDGET && pairs.length) break;
      height += drawnSize.height + 120;
      const id = `page-${row}`;
      const oldSize = drawn.old ? { width: drawn.old.width, height: drawn.old.height } : undefined;
      const newSize = drawn.new ? { width: drawn.new.width, height: drawn.new.height } : undefined;
      if (drawn.old) sources.push({ id: `${id}-old`, size: oldSize!, raster: drawn.old });
      if (drawn.new) sources.push({ id: `${id}-new`, size: newSize!, raster: drawn.new });
      const boxes = rowBoxes(shown, pageRows[row]!, newSize).filter((b) => model.changes.some((c) => c.number === b.id + 1));
      pairs.push({
        title: rowName(pageRows[row]!),
        ...(drawn.old && oldSize ? { old: { id: `${id}-old`, label: 'Old Version', size: oldSize, boxes: boxesOf(boxes, 'old') } } : {}),
        ...(drawn.new && newSize ? { new: { id: `${id}-new`, label: 'New Version', size: newSize, boxes: boxesOf(boxes, 'new') } } : {}),
      });
      key.push(keyRow(model.changes[k]!, index + 1));
    }
  }

  // The changed places of the documents: every change the export holds that the view shows.
  model.changes.forEach((change, k) => {
    if (pageOnly.has(k)) return;
    const index = order[k]!;
    const place = placeOf(viewRows, index);
    rows.push({
      number: change.number,
      symbol: change.symbol,
      type: change.type,
      label: change.label,
      where: change.where,
      ...(place?.tag ? { tag: place.tag } : {}),
      ...(place?.oldTag ? { oldTag: place.oldTag } : {}),
      ...(place?.newTag ? { newTag: place.newTag } : {}),
      ...(place?.old ? { old: place.old } : {}),
      ...(place?.new ? { new: place.new } : {}),
    });
  });
  return { pairs, key, rows, sources, total: model.changes.length };
}
