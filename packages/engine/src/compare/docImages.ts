// Pictures inside Word files (Stage 6 Part G, SPEC 3.4, DOC-6, SPEC Stage 6
// decisions 135, 136 and 149).
//
// A Word file has no drawn page, so a picture's place is its place in the
// story: the pictures are lined up together with the paragraphs, headings,
// list items and tables around them, by the same longest-common-run alignment
// the text comparer uses (align.ts). A picture's key is a hash of its bytes, so
// the same bytes are the same picture and are never decoded.
// 1. A picture lined up with the same bytes (an anchor): no card, or Image
//    resized when its display width or height differs by more than
//    RESIZE_TOLERANCE_PT.
// 2. A picture left over whose bytes a picture left over on the other side
//    also has, in any gap: Image resized when its display size differs, else
//    Image moved (both places linked, locked decision 1). One card, never both.
// 3. Still left over, in the same gap, in order: an old and a new picture whose
//    bytes differ. Two PNG, JPEG or WebP pictures are decoded by the Stage 5
//    readers, reduced to the smaller of their two display sizes at 150 dpi
//    (never enlarged), and compared by the picture comparison as it is. Any
//    area, or a move of the content inside the picture that the alignment
//    accepts, makes one Image changed, and no Image resized beside it. No area (a
//    re-encoded picture): Image resized when the display size differs, else no
//    card. Any other pair (EMF, WMF, TIFF, a link, a picture that does not
//    decode) is compared by its bytes only: one Image changed (decision 136).
// 4. Still left over: Image removed and Image added.
// Pictures in headers and footers are compared the same way within their band
// (section, kind and variant, decision 56); the same change in several
// sections is one card, at the first of them.

import type { ChangeCard, ChangeCardOf } from '../model/change.ts';
import type { Block, DocumentImage, DocumentModel, HeaderFooter } from '../model/document.ts';
import type { Raster, Size } from '../model/file.ts';
import type { LocationOfKind } from '../model/location.ts';
import { MESSAGES } from '../model/messages.ts';
import { ReadRefusal } from '../readers/refusal.ts';
import { readPng } from '../readers/png/read.ts';
import { readJpg } from '../readers/jpg/read.ts';
import { readWebp } from '../readers/webp/read.ts';
import { reduce } from '../readers/raster/reduce.ts';
import type { OpenedPicture } from '../readers/raster/picture.ts';
import { DECODED_TYPES } from '../readers/docx/pictures.ts';
import { comparePictures } from './pictures/compare.ts';
import { align } from './align.ts';
import { blockKey, isTextBlock } from './text.ts';
import { slot } from './headers.ts';
import { withRef } from './refs.ts';
import type { CompareOptions } from './options.ts';

/** A display width or height that differs by more than this many points is a resize (decision 149). */
export const RESIZE_TOLERANCE_PT = 0.5;

/** Pictures are compared at their display size at this many pixels per inch (decision 149, as decision 146's 150 dpi). */
export const COMPARE_DPI = 150;

/** A refusal while decoding a picture of one file: that file is refused. */
export class PictureRefusal extends ReadRefusal {
  readonly side: 'old' | 'new';
  constructor(side: 'old' | 'new', refusal: ReadRefusal) {
    super(refusal.refusal);
    this.side = side;
  }
}

/** FNV-1a over the bytes, with the length: a key for lining up. Equal keys are checked byte by byte. */
export function hashKey(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i]!, 0x01000193);
  return `\u0000image\u0000${bytes.length}:${(h >>> 0).toString(16)}`;
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

const resized = (a: DocumentImage, b: DocumentImage) =>
  Math.abs(a.displaySize.width - b.displaySize.width) > RESIZE_TOLERANCE_PT
  || Math.abs(a.displaySize.height - b.displaySize.height) > RESIZE_TOLERANCE_PT;

interface Item {
  readonly key: string;
  readonly image?: DocumentImage;
  /** Pictures only: the index among the pictures, in order. */
  readonly imageIndex: number;
  /** How many text blocks and tables come before it: where its cards go among the text cards. */
  readonly textBefore: number;
}

function items(blocks: readonly Block[], options: CompareOptions): Item[] {
  let text = 0;
  let images = 0;
  const out: Item[] = [];
  for (const b of blocks) {
    if (b.kind === 'image') out.push({ key: hashKey(b.bytes), image: b, imageIndex: images++, textBefore: text });
    else if (isTextBlock(b) || b.kind === 'table') out.push({ key: blockKey(b, options), imageIndex: -1, textBefore: text++ });
  }
  return out;
}

type Pictured = Item & { readonly image: DocumentImage };
const isPicture = (x: Item): x is Pictured => x.image !== undefined;

/** One finding of steps 1 to 4, before any picture is decoded. `order` places its card among the text cards. */
type Found =
  | { readonly kind: 'resized' | 'moved' | 'suspect'; readonly old: Pictured; readonly new: Pictured; readonly order: number }
  | { readonly kind: 'added'; readonly new: Pictured; readonly order: number }
  | { readonly kind: 'removed'; readonly old: Pictured; readonly order: number };

/** Steps 1, 2 and 4, and the suspects of step 3. Pure: keys, bytes and sizes only. */
export function matchStoryImages(a: readonly Item[], b: readonly Item[]): Found[] {
  const found: Found[] = [];
  const at = (x: Item) => x.textBefore - 0.25;
  const gaps: { old: Pictured[]; new: Pictured[]; order: number }[] = [];
  let i = 0;
  let j = 0;
  for (const [oi, nj] of [...align(a.map((x) => x.key), b.map((x) => x.key)), [a.length, b.length] as const]) {
    if (oi > i || nj > j) {
      const order = nj < b.length ? at(b[nj]!) : (b.at(-1)?.textBefore ?? 0) + 0.75;
      gaps.push({ old: a.slice(i, oi).filter(isPicture), new: b.slice(j, nj).filter(isPicture), order });
    }
    if (oi < a.length && nj < b.length) {
      const o = a[oi]!;
      const n = b[nj]!;
      if (isPicture(o) && isPicture(n)) {
        // The same key is the same bytes but for a hash collision, which is then compared as a suspect.
        if (!sameBytes(o.image.bytes, n.image.bytes)) found.push({ kind: 'suspect', old: o, new: n, order: at(n) });
        else if (resized(o.image, n.image)) found.push({ kind: 'resized', old: o, new: n, order: at(n) });
      }
    }
    i = oi + 1;
    j = nj + 1;
  }
  // 2. The same bytes in another place.
  const leftNew = new Set(gaps.flatMap((g) => g.new));
  const leftOld = new Set<Pictured>();
  for (const o of gaps.flatMap((g) => g.old)) {
    const n = [...leftNew].find((x) => x.key === o.key && sameBytes(x.image.bytes, o.image.bytes));
    if (!n) { leftOld.add(o); continue; }
    leftNew.delete(n);
    found.push({ kind: resized(o.image, n.image) ? 'resized' : 'moved', old: o, new: n, order: at(n) });
  }
  // 3 and 4, gap by gap.
  for (const g of gaps) {
    const olds = g.old.filter((x) => leftOld.has(x));
    const news = g.new.filter((x) => leftNew.has(x));
    const pairs = Math.min(olds.length, news.length);
    for (let k = 0; k < pairs; k++) found.push({ kind: 'suspect', old: olds[k]!, new: news[k]!, order: at(news[k]!) });
    for (const o of olds.slice(pairs)) found.push({ kind: 'removed', old: o, order: g.order });
    for (const n of news.slice(pairs)) found.push({ kind: 'added', new: n, order: at(n) });
  }
  return found;
}

const READERS: Record<string, (bytes: Uint8Array) => Promise<OpenedPicture>> = {
  png: async (bytes) => readPng(bytes),
  jpg: readJpg,
  webp: readWebp,
};

/** A picture decoded, or undefined when it is compared by its bytes only (not PNG, JPEG or WebP, or damaged). */
async function decode(image: DocumentImage, side: 'old' | 'new'): Promise<Raster | undefined> {
  const format = DECODED_TYPES[image.mediaType];
  if (!format) return undefined;
  try {
    return (await READERS[format]!(image.bytes)).pixels;
  } catch (error) {
    if (!(error instanceof ReadRefusal)) throw error;
    // Decision 149, default 5: a damaged picture is compared by its bytes. Anything else (unsafe) refuses the file.
    if (error.refusal === MESSAGES.damaged) return undefined;
    throw new PictureRefusal(side, error);
  }
}

/** The pixel size a picture is compared at: its display size at COMPARE_DPI, never more than it has. */
function compareSize(picture: Raster, image: DocumentImage): Size {
  const scale = COMPARE_DPI / 72;
  const { width, height } = image.displaySize;
  const w = width > 0 ? Math.round(width * scale) : picture.width;
  const h = height > 0 ? Math.round(height * scale) : picture.height;
  return { width: Math.max(1, Math.min(picture.width, w)), height: Math.max(1, Math.min(picture.height, h)) };
}

export interface DocImageOptions {
  readonly sensitivity?: number;
  readonly checkCancel?: () => void;
  /**
   * Progress of step 3 (decision 149 (o)): called with 0 and the number of picture pairs that must be decoded and
   * compared, before the first, and after each one. Never called when there are none. Identical bytes, bytes-only
   * pairs and a pair already compared in another band are not counted.
   */
  readonly onPair?: (done: number, pairs: number) => void;
  /**
   * The answers of the pairs already decoded and compared, by pair, kept between the comparisons of the same two
   * files (Stage 8 Part C3, SPEC decision 170): a pair found here is not decoded again, and is not counted for the
   * progress line. The answers of this comparison are added to it. Left out, nothing is kept.
   */
  readonly known?: Map<string, boolean>;
}

/** A pair step 3 decodes: two pictures the Stage 5 readers can open. */
type Pair = { readonly old: Pictured; readonly new: Pictured };
const both = (f: Pair) => f.old.image.mediaType in DECODED_TYPES && f.new.image.mediaType in DECODED_TYPES;
const decodes = (f: Found): f is Found & Pair => f.kind === 'suspect' && both(f);
const pairKey = (f: Pair) => `${f.old.key}\u0001${f.new.key}`;

/** Step 3 for a whole comparison: each decoded pair once, counted for the progress line. */
function comparer(found: readonly Found[], options: DocImageOptions) {
  const known = options.known ?? new Map<string, boolean>();
  const pairs = new Set(found.filter(decodes).map(pairKey).filter((key) => !known.has(key))).size;
  let done = 0;
  if (pairs > 0) options.onPair?.(0, pairs);
  return async (f: Pair): Promise<boolean> => {
    if (!both(f)) return looksSame(f.old.image, f.new.image, options); // bytes only: nothing decoded
    const key = pairKey(f);
    const seen = known.get(key);
    if (seen !== undefined) return seen;
    const same = await looksSame(f.old.image, f.new.image, options);
    known.set(key, same);
    options.onPair?.(++done, pairs);
    return same;
  };
}
type Compare = ReturnType<typeof comparer>;

/** Step 3 for one pair: true when the two pictures look the same (no area at the sensitivity). */
async function looksSame(o: DocumentImage, n: DocumentImage, options: DocImageOptions): Promise<boolean> {
  const check = options.checkCancel ?? (() => {});
  check();
  const oldPicture = await decode(o, 'old');
  if (!oldPicture) return false;
  const newPicture = await decode(n, 'new');
  if (!newPicture) return false;
  check();
  // Both at the smaller of the two display sizes, so a picture shown larger is not itself a difference.
  const a = compareSize(oldPicture, o);
  const b = compareSize(newPicture, n);
  const size = { width: Math.min(a.width, b.width), height: Math.min(a.height, b.height) };
  const fit = (r: Raster) => (r.width === size.width && r.height === size.height ? r : reduce(r, size));
  const { findings, alignment } = comparePictures(fit(oldPicture), fit(newPicture), {
    ...(options.sensitivity !== undefined ? { sensitivity: options.sensitivity } : {}), checkCancel: check,
  });
  // A move the alignment accepted (the content shifted, scaled or turned inside the picture) is a change too:
  // the comparison then reports only what is left after the move (decision 149).
  return findings.length === 0 && alignment === undefined;
}

type ImageLocation = LocationOfKind<'page' | 'underHeading' | 'startOfDocument' | 'line' | 'tableRow' | 'header' | 'footer'>;

/** SPEC section 5 for a picture in the story (decision 149): its table row, else its page, else the heading above. */
function storyLocation(image: DocumentImage): ImageLocation {
  const { tableRow, page, underHeading } = image.placement;
  if (tableRow) return { kind: 'tableRow', table: tableRow.table, row: tableRow.row };
  if (page !== undefined) return { kind: 'page', page };
  if (underHeading !== undefined) return { kind: 'underHeading', heading: underHeading };
  return { kind: 'startOfDocument' };
}

const card = (label: 'Image added' | 'Image removed' | 'Image changed' | 'Image moved' | 'Image resized', location: ImageLocation, oldLocation?: ImageLocation): ChangeCard => {
  const type = label === 'Image added' ? 'Added' : label === 'Image removed' ? 'Removed' : 'Modified';
  return { type, label, contentType: 'Image', significance: 'Major', location, ...(oldLocation ? { oldLocation } : {}) } as ChangeCardOf<typeof label>;
};

/** The cards of a list of findings, in order; suspects decoded one pair at a time. */
async function cardsFor(
  found: readonly Found[], same: Compare, where: (x: Pictured) => ImageLocation, ref: (f: Found) => object,
): Promise<{ order: number; card: ChangeCard; found: Found }[]> {
  const out: { order: number; card: ChangeCard; found: Found }[] = [];
  const push = (f: Found, c: ChangeCard) => out.push({ order: f.order, card: withRef(c, ref(f)), found: f });
  for (const f of found) {
    if (f.kind === 'added') push(f, card('Image added', where(f.new)));
    else if (f.kind === 'removed') push(f, card('Image removed', where(f.old)));
    else if (f.kind === 'resized') push(f, card('Image resized', where(f.new)));
    else if (f.kind === 'moved') push(f, card('Image moved', where(f.new), where(f.old)));
    else if (!(await same(f))) push(f, card('Image changed', where(f.new)));
    else if (resized(f.old.image, f.new.image)) push(f, card('Image resized', where(f.new)));
  }
  return out;
}

const hasPictures = (doc: DocumentModel) =>
  doc.story.some((b) => b.kind === 'image') || [...doc.headers, ...doc.footers].some((h) => h.images?.length);

/**
 * The picture cards of two Word files: those of the story, each with its place among the text cards (for
 * compareText's `extra`), and those of the headers and footers, in band order. Throws PictureRefusal when a
 * picture that must be decoded is refused for a reason other than damage.
 */
export async function compareDocImages(
  oldDoc: DocumentModel, newDoc: DocumentModel, options: CompareOptions = {}, extra: DocImageOptions = {},
): Promise<{ story: { order: number; card: ChangeCard }[]; bands: ChangeCard[] }> {
  if (!hasPictures(oldDoc) && !hasPictures(newDoc)) return { story: [], bands: [] };
  const settings: DocImageOptions = { ...(options.sensitivity !== undefined ? { sensitivity: options.sensitivity } : {}), ...extra };
  // Everything is matched first, so the progress line knows how many pairs step 3 will compare.
  const found = matchStoryImages(items(oldDoc.story, options), items(newDoc.story, options));
  const headerBands = bandFound('header', oldDoc.headers, newDoc.headers);
  const footerBands = bandFound('footer', oldDoc.footers, newDoc.footers);
  const same = comparer([...found, ...[...headerBands, ...footerBands].flatMap((b) => b.found)], settings);
  const story = (await cardsFor(found, same, (x) => storyLocation(x.image), (f) => ({
    ...('old' in f ? { oldImage: f.old.imageIndex } : {}), ...('new' in f ? { newImage: f.new.imageIndex } : {}),
  }))).map(({ order, card: c }) => ({ order, card: c }));
  const bands = [...(await bandCards('header', headerBands, same)), ...(await bandCards('footer', footerBands, same))];
  return { story, bands };
}

const VARIANT_ORDER = { default: 0, first: 1, even: 2 } as const;
const bandOrder = (h: HeaderFooter) => (h.section ?? h.page ?? 0) * 10 + VARIANT_ORDER[h.variant ?? 'default'];

interface BandFound { readonly slot: string; readonly location: ImageLocation; readonly found: Found[] }

/** Steps 1, 2 and 4 and the suspects of each band, in band order. */
function bandFound(kind: 'header' | 'footer', olds: readonly HeaderFooter[], news: readonly HeaderFooter[]): BandFound[] {
  const oldBySlot = new Map(olds.map((h) => [slot(h), h]));
  const newBySlot = new Map(news.map((h) => [slot(h), h]));
  const slots = [...new Set([...oldBySlot.keys(), ...newBySlot.keys()])]
    .sort((x, y) => bandOrder((newBySlot.get(x) ?? oldBySlot.get(x))!) - bandOrder((newBySlot.get(y) ?? oldBySlot.get(y))!));
  const list = (h: HeaderFooter | undefined): Item[] =>
    (h?.images ?? []).map((image, k) => ({ key: hashKey(image.bytes), image, imageIndex: k, textBefore: k }));
  return slots.map((s) => {
    const o = oldBySlot.get(s);
    const n = newBySlot.get(s);
    const at = (n ?? o)!;
    return { slot: s, location: { kind, ...(at.page !== undefined ? { page: at.page } : {}) } as ImageLocation, found: matchStoryImages(list(o), list(n)) };
  });
}

async function bandCards(kind: 'header' | 'footer', bands: readonly BandFound[], same: Compare): Promise<ChangeCard[]> {
  const out: ChangeCard[] = [];
  const reported = new Set<string>();
  for (const { slot: s, location, found } of bands) {
    for (const { card: c, found: f } of await cardsFor(found, same, () => location, () => ({ band: `${kind} ${s}` }))) {
      // The same change in several sections is one card, at the first of them (decision 56).
      const same = `${c.label}\u0000${'old' in f ? f.old.key : ''}\u0000${'new' in f ? f.new.key : ''}`;
      if (reported.has(same)) continue;
      reported.add(same);
      out.push(c);
    }
  }
  return out;
}
