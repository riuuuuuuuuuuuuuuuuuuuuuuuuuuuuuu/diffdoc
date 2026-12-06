// The layout of the PNG export (Stage 9 Part D, plan decision 6): where every line, picture and
// numbered box goes in the picture, and what is left out of it.
//
// The layout is plain data (a list of drawing steps), so it can be checked against the export
// model in a test without a canvas, and drawn in a worker (an OffscreenCanvas) or on the page.
//
// What the PNG holds (decision 6):
// - the "Left out of this export" block at the top, and the cut-off line at the top and at the
//   foot when the picture was cut;
// - images and SVG: the old and the new side by side with the numbered boxes as on screen, and a
//   key under them (the symbol, the label and the location of each change that is shown);
// - a PDF: the page pairs (the changes the text views cannot show) in a page view, the other
//   changes as the changed places;
// - TXT, MD and Word: the changed places side by side, the old words struck through in red and the
//   new words highlighted in green, drawn by our own code.
//
// The limits (decision 6): a picture is at most 4,000 px on its longer side, and the whole PNG is at
// most 16 megapixels. A picture that would be taller stops and says how many changes are not in it:
// "and 37 more changes: see the PDF or HTML export".

/** The width of every PNG export, in pixels. */
export const PNG_WIDTH = 1600;

/** The whole PNG is at most this many pixels (decision 6): 16 megapixels. */
export const PNG_MAX_PIXELS = 16_000_000;

/** A picture inside the PNG is at most this many pixels on its longer side (decision 6). */
export const PNG_PICTURE_MAX = 4000;

/** The margin at the left and the right. */
export const PNG_MARGIN = 48;
/** The gap between the old and the new picture. */
export const PNG_GAP = 40;
/** The width of one picture of a pair. */
export const PNG_COLUMN = Math.floor((PNG_WIDTH - 2 * PNG_MARGIN - PNG_GAP) / 2);
/** The tallest a PNG export may be: 16 megapixels at this width. */
export const PNG_MAX_HEIGHT = Math.floor(PNG_MAX_PIXELS / PNG_WIDTH);

/** The colours of the site's own look (light), the colour rule of SPEC section 2. */
export const PNG_COLOURS = {
  text: '#111827',
  muted: '#4b5563',
  subtle: '#6b7280',
  border: '#e5e9f2',
  surface: '#ffffff',
  green: '#16a34a',
  greenBg: '#e3f6ea',
  greenText: '#166534',
  red: '#dc2626',
  redBg: '#fde8e8',
  redText: '#991b1b',
  yellow: '#a16207',
  yellowBg: '#fef3c7',
  yellowText: '#854d0e',
  dotYellow: '#f5b50a',
} as const;

/** The colour of a change's symbol (SPEC section 2: the type is a symbol too). */
export const pngTypeColour = (type: 'Added' | 'Removed' | 'Modified'): string =>
  type === 'Added' ? PNG_COLOURS.green : type === 'Removed' ? PNG_COLOURS.red : PNG_COLOURS.yellow;

/** The colour of a change's box on a picture: the screen's own box colour. */
export const pngBoxColour = (type: 'Added' | 'Removed' | 'Modified'): string =>
  type === 'Added' ? PNG_COLOURS.green : type === 'Removed' ? PNG_COLOURS.red : PNG_COLOURS.dotYellow;

/**
 * The symbol of a change's type, drawn inside its box (Stage 11 Part F, SPEC decision 201): the same
 * "+", "−" and "~" the summary counts use, so no change is told by colour alone.
 */
export const pngSymbol = (type: 'Added' | 'Removed' | 'Modified'): string =>
  type === 'Added' ? '+' : type === 'Removed' ? '−' : '~';

/** The colours of the symbol inside a box: its own tint, and the type's colour dark enough to read on it. */
export const pngSymbolColours = (type: 'Added' | 'Removed' | 'Modified'): { readonly bg: string; readonly fg: string } =>
  type === 'Added' ? { bg: PNG_COLOURS.greenBg, fg: PNG_COLOURS.greenText }
    : type === 'Removed' ? { bg: PNG_COLOURS.redBg, fg: PNG_COLOURS.redText }
      : { bg: PNG_COLOURS.yellowBg, fg: PNG_COLOURS.yellowText };

/** The sans-serif the picture is drawn in. */
const SANS = "'Helvetica Neue', Arial, sans-serif";

/** A font of the picture. */
export const pngFont = (size: number, bold = false): string => `${bold ? 'bold ' : ''}${size}px ${SANS}`;

/** The sizes and the line heights of the picture. */
const TITLE = 34, TITLE_H = 46;
const SUBTITLE = 18, SUBTITLE_H = 26;
const DATE = 16, DATE_H = 26;
const HEADING = 20, HEADING_H = 32;
const BODY = 18, BODY_H = 27;
const SMALL = 16, SMALL_H = 24;
const TINY = 14, TINY_H = 20;
/** The gutter of the "Old" and "New" words beside a changed place. */
const SIDE_GUTTER = 46;
/** The room left on the right of a line of words, so a font a little wider than the one measured still fits. */
const WRAP_SLACK = 0.98;

/** How a text is measured: the width of a string in a font. */
export type PngMeasure = (text: string, font: string) => number;

/** One piece of a changed place: the same words, the old ones or the new ones. */
export interface PngTextPart {
  readonly text: string;
  /** `same`: the words both files have; `old`: the words only the old file has; `new`: the words only the new file has. */
  readonly op: 'same' | 'old' | 'new';
}

/** A numbered box on a picture, in the picture's own pixels (as the screen draws it). */
export interface PngBox {
  readonly number: number;
  readonly type: 'Added' | 'Removed' | 'Modified';
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** One side of a pair of pictures. */
export interface PngPictureSide {
  /** The id of the picture's pixels (the bitmap the drawing looks up). */
  readonly id: string;
  /** The word above it: "Old Version", "New Version". */
  readonly label: string;
  /** The picture's own size, in its own pixels. */
  readonly size: { readonly width: number; readonly height: number };
  readonly boxes: readonly PngBox[];
}

/** One pair of pictures: the old and the new side by side. */
export interface PngPair {
  /** The word above the pair: "Pictures", "Drawings", "Page 3". */
  readonly title: string;
  readonly old?: PngPictureSide | undefined;
  readonly new?: PngPictureSide | undefined;
  /** A quiet line under the pair ("These look identical."). */
  readonly note?: string | undefined;
}

/** One change of the key: the symbol, the label and the location. */
export interface PngKeyRow {
  /** The number on the change's box, when it has one (an area's number, a page change's number). */
  readonly number?: number;
  readonly symbol: string;
  readonly type: 'Added' | 'Removed' | 'Modified';
  readonly label: string;
  readonly where: string;
}

/** One change shown as words: the changed place, the old side and the new side. */
export interface PngRow {
  readonly number: number;
  readonly symbol: string;
  readonly type: 'Added' | 'Removed' | 'Modified';
  readonly label: string;
  readonly where: string;
  /** A note about the place ("Spacing changed"). */
  readonly tag?: string | undefined;
  /** The old side's note ("Moved to Line 30"), the screen's own words (12.40). */
  readonly oldTag?: string | undefined;
  /** The new side's note ("Moved from Line 30"), the screen's own words (12.40). */
  readonly newTag?: string | undefined;
  readonly old?: readonly PngTextPart[] | undefined;
  readonly new?: readonly PngTextPart[] | undefined;
}

/** What the layout needs to know. */
export interface PngLayoutInput {
  /** The name of the new file: the title of the picture. */
  readonly title: string;
  /** The two files, in one line. */
  readonly subtitle: string;
  /** When the export was made. */
  readonly date: string;
  /** The "Left out of this export" block, as the export model holds it. */
  readonly leftOut: readonly string[];
  /**
   * The quiet line about a very long line drawn shorter (Stage 12 Part J, round 4, the owner's
   * answer 12.34): the same words the screen shows above its view.
   */
  readonly quiet?: string | undefined;
  /** The pairs of pictures to draw. */
  readonly pairs: readonly PngPair[];
  /** The changes shown as boxes, in list order: the key under the pictures. */
  readonly key: readonly PngKeyRow[];
  /** The changes shown as words, in list order. */
  readonly rows: readonly PngRow[];
  /** How many changes the export holds in all (the ones that do not fit are left out). */
  readonly total: number;
  /** The line that says the picture was cut, with the number of changes that are not in it. */
  readonly cutLine: (count: number) => string;
  /** How a text is measured. */
  readonly measure: PngMeasure;
}

/** One step of the drawing. */
export type PngOp =
  | { readonly kind: 'rect'; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly fill?: string; readonly stroke?: string; readonly lineWidth?: number }
  | { readonly kind: 'text'; readonly x: number; readonly y: number; readonly text: string; readonly font: string; readonly fill: string; readonly strike?: string; readonly background?: string }
  | { readonly kind: 'image'; readonly id: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  | { readonly kind: 'box'; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly colour: string; readonly number: number; readonly type: 'Added' | 'Removed' | 'Modified' };

/** What the layout says about itself: what the picture holds and what it leaves out. */
export interface PngFacts {
  /** The changes the picture holds: the key's changes first, then the changed places. */
  readonly changes: readonly { readonly number?: number; readonly symbol: string; readonly label: string; readonly where: string }[];
  /** The changes the picture leaves out, and the line that says so. */
  readonly cut: { readonly count: number; readonly line: string } | undefined;
  /** The numbered boxes the picture draws, and where. */
  readonly boxes: readonly { readonly number: number; readonly picture: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly colour: string }[];
  /** The pictures the picture draws, and where. */
  readonly pictures: readonly { readonly id: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number; readonly naturalWidth: number; readonly naturalHeight: number }[];
  /** The "Left out" block as it is drawn, with the cut-off line in it. */
  readonly leftOut: readonly string[];
}

/** The whole layout: the picture's size, its steps and what it says about itself. */
export interface PngLayout {
  readonly width: number;
  readonly height: number;
  readonly ops: readonly PngOp[];
  readonly facts: PngFacts;
}

/** One line of a changed place: its pieces and where each one starts. */
interface WrappedLine {
  readonly parts: readonly { readonly part: PngTextPart; readonly text: string; readonly x: number; readonly width: number }[];
  readonly width: number;
}

/**
 * A word too wide for the column, broken at the character into the pieces that fit (Stage 12 Part K,
 * round 4: the text the picture draws lies inside the picture). Nothing is lost and nothing is
 * doubled: the pieces, put one after the other, are the word.
 */
export function piecesForWidth(text: string, maxWidth: number, font: string, measure: PngMeasure): string[] {
  const whole = measure(text, font);
  if (whole <= maxWidth || maxWidth <= 0) return [text];
  // How many characters fit, at the average width of a character of this word.
  const each = whole / text.length;
  const pieces: string[] = [];
  let at = 0;
  while (at < text.length) {
    let size = Math.max(1, Math.min(text.length - at, Math.floor(maxWidth / each)));
    while (size > 1 && measure(text.slice(at, at + size), font) > maxWidth) size -= 1;
    pieces.push(text.slice(at, at + size));
    at += size;
  }
  return pieces;
}

/**
 * The pieces of a changed place, wrapped into lines that fit the width. A word is never broken
 * unless it is too wide for the column on its own (then it is broken at the character, so that the
 * text lies inside the picture); a space at the end of a line is dropped.
 */
export function wrapParts(parts: readonly PngTextPart[], maxWidth: number, font: string, measure: PngMeasure): WrappedLine[] {
  const lines: WrappedLine[] = [];
  let current: { part: PngTextPart; text: string; x: number; width: number }[] = [];
  let x = 0;
  const flush = () => { if (current.length) lines.push({ parts: current, width: x }); current = []; x = 0; };
  for (const part of parts) {
    for (const token of part.text.split(/(\s+)/)) {
      if (!token) continue;
      const width = measure(token, font);
      if (/^\s+$/.test(token)) {
        if (!current.length) continue; // a line never starts with a space
        current.push({ part, text: token, x, width });
        x += width;
        continue;
      }
      if (width > maxWidth) {
        // The word is wider than the column: it is broken at the character, and the pieces follow
        // one another on the lines below.
        for (const piece of piecesForWidth(token, maxWidth, font, measure)) {
          const pieceWidth = measure(piece, font);
          if (x + pieceWidth > maxWidth && current.length) flush();
          current.push({ part, text: piece, x, width: pieceWidth });
          x += pieceWidth;
        }
        continue;
      }
      if (x + width > maxWidth && current.length) flush();
      current.push({ part, text: token, x, width });
      x += width;
    }
  }
  flush();
  return lines;
}

/** The size a picture is drawn at: it fits its column, and it is at most 4,000 px on its longer side. */
export function pngPictureSize(size: { readonly width: number; readonly height: number }, column: number): { readonly width: number; readonly height: number } {
  const w = Math.max(1, size.width), h = Math.max(1, size.height);
  const scale = Math.min(1, column / w, PNG_PICTURE_MAX / w, PNG_PICTURE_MAX / h);
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

/**
 * The layout of the picture.
 *
 * The height is decided in one pass: the pictures take what they need, and the key and the changed
 * places take what is left. A change that does not fit is left out, and the cut-off line says how
 * many.
 */
export function layoutPng(input: PngLayoutInput): PngLayout {
  const { measure } = input;
  const ops: PngOp[] = [];
  const boxes: { number: number; picture: string; x: number; y: number; width: number; height: number; colour: string }[] = [];
  const pictures: { id: string; x: number; y: number; width: number; height: number; naturalWidth: number; naturalHeight: number }[] = [];
  const shown: { number?: number; symbol: string; label: string; where: string }[] = [];

  // The pictures: how big each one is drawn, and how much of the picture they take.
  const pairSizes = input.pairs.map((pair) => {
    const old = pair.old ? pngPictureSize(pair.old.size, PNG_COLUMN) : undefined;
    const newer = pair.new ? pngPictureSize(pair.new.size, PNG_COLUMN) : undefined;
    return { old, new: newer, height: Math.max(old?.height ?? 0, newer?.height ?? 0) };
  });
  const pairHeight = (k: number) => HEADING_H + TINY_H + 4 + pairSizes[k]!.height + 8 + (input.pairs[k]!.note ? SMALL_H : 0) + 16;
  const pairsHeight = input.pairs.reduce((sum, _, k) => sum + pairHeight(k), 0);

  // The top block: the title, the files, the date and the "Left out" block. The cut-off line is
  // counted in from the start, so the room for it is never taken from the changes.
  const leftOutLines = Math.max(1, input.leftOut.length) + 1;
  const quietHeight = input.quiet ? SMALL_H : 0;
  const topHeight = TITLE_H + SUBTITLE_H + DATE_H + 20 + quietHeight + HEADING_H + leftOutLines * SMALL_H + 24;
  const footHeight = SMALL_H + 24;

  // The room the key and the changed places may take.
  const contentRoom = Math.max(0, PNG_MAX_HEIGHT - topHeight - footHeight - pairsHeight);
  const bodyFont = pngFont(BODY);
  const wordsWidth = PNG_WIDTH - 2 * PNG_MARGIN - SIDE_GUTTER;
  const rowHeight = (row: PngRow): number => {
    const old = row.old ? wrapParts(row.old, wordsWidth * WRAP_SLACK, bodyFont, measure).length : 0;
    const newer = row.new ? wrapParts(row.new, wordsWidth * WRAP_SLACK, bodyFont, measure).length : 0;
    const oldTag = row.oldTag ? SMALL_H : 0;
    const newTag = row.newTag ? SMALL_H : 0;
    return BODY_H + SMALL_H + (row.tag ? SMALL_H : 0) + oldTag + Math.max(old, 1) * BODY_H + newTag + Math.max(newer, 1) * BODY_H + 18;
  };

  // The key and the changed places: as many as fit, in list order.
  const keyShown: PngKeyRow[] = [];
  let room = contentRoom;
  for (const row of input.key) {
    const height = SMALL_H + (keyShown.length === 0 ? HEADING_H : 0);
    if (height > room) break;
    room -= height;
    keyShown.push(row);
  }
  const rowsShown: PngRow[] = [];
  for (const row of input.rows) {
    const height = rowHeight(row);
    if (height > room) break;
    room -= height;
    rowsShown.push(row);
  }
  const cut = input.total - keyShown.length - rowsShown.length;
  const cutLine = cut > 0 ? input.cutLine(cut) : undefined;

  // The "Left out" block as it is drawn: the model's own lines, and the cut-off line in it.
  const leftOut = cutLine
    ? [...input.leftOut.filter((line) => !line.startsWith('Every change is included.')), cutLine]
    : [...input.leftOut];

  // ---- the picture ----
  let y = PNG_MARGIN;
  const text = (x: number, top: number, value: string, font: string, fill: string, extra: { strike?: string; background?: string } = {}) => {
    if (!value) return;
    ops.push({ kind: 'text', x, y: top, text: value, font, fill, ...extra });
  };

  text(PNG_MARGIN, y, input.title, pngFont(TITLE, true), PNG_COLOURS.text);
  y += TITLE_H;
  text(PNG_MARGIN, y, input.subtitle, pngFont(SUBTITLE), PNG_COLOURS.muted);
  y += SUBTITLE_H;
  text(PNG_MARGIN, y, input.date, pngFont(DATE), PNG_COLOURS.subtle);
  y += DATE_H + 20;
  // The quiet line about a very long line drawn shorter (12.34), under the date.
  if (input.quiet) {
    text(PNG_MARGIN, y, input.quiet, pngFont(SMALL), PNG_COLOURS.muted);
    y += SMALL_H;
  }

  text(PNG_MARGIN, y, 'Left out of this export', pngFont(HEADING, true), PNG_COLOURS.text);
  y += HEADING_H;
  for (const line of leftOut) {
    text(PNG_MARGIN, y, `· ${line}`, pngFont(SMALL), PNG_COLOURS.muted);
    y += SMALL_H;
  }
  y += 24;

  // The pairs of pictures.
  input.pairs.forEach((pair, k) => {
    const size = pairSizes[k]!;
    text(PNG_MARGIN, y, pair.title, pngFont(HEADING, true), PNG_COLOURS.text);
    y += HEADING_H;
    const top = y;
    ([['old', pair.old, size.old, PNG_MARGIN], ['new', pair.new, size.new, PNG_MARGIN + PNG_COLUMN + PNG_GAP]] as const).forEach(([side, picture, drawn, x]) => {
      if (!picture || !drawn) return;
      text(x, top, picture.label, pngFont(TINY, true), side === 'old' ? PNG_COLOURS.red : PNG_COLOURS.green);
      const py = top + TINY_H + 4;
      ops.push({ kind: 'image', id: picture.id, x, y: py, width: drawn.width, height: drawn.height });
      pictures.push({ id: picture.id, x, y: py, width: drawn.width, height: drawn.height, naturalWidth: picture.size.width, naturalHeight: picture.size.height });
      // The numbered boxes, as on screen: the box of the picture's own pixels, drawn where it falls.
      const scaleX = drawn.width / Math.max(1, picture.size.width);
      const scaleY = drawn.height / Math.max(1, picture.size.height);
      for (const box of picture.boxes) {
        const bx = x + box.box.x * scaleX, by = py + box.box.y * scaleY;
        const bw = box.box.width * scaleX, bh = box.box.height * scaleY;
        ops.push({ kind: 'box', x: bx, y: by, width: bw, height: bh, colour: pngBoxColour(box.type), number: box.number, type: box.type });
        boxes.push({ number: box.number, picture: picture.id, x: bx, y: by, width: bw, height: bh, colour: pngBoxColour(box.type) });
      }
    });
    y = top + TINY_H + 4 + size.height + 8;
    if (pair.note) {
      text(PNG_MARGIN, y, pair.note, pngFont(SMALL), PNG_COLOURS.muted);
      y += SMALL_H;
    }
    y += 16;
  });

  // The key: the changes that are shown as boxes.
  if (keyShown.length) {
    text(PNG_MARGIN, y, 'Changes', pngFont(HEADING, true), PNG_COLOURS.text);
    y += HEADING_H;
    for (const row of keyShown) {
      const colour = pngTypeColour(row.type);
      const at = row.number === undefined ? PNG_MARGIN : PNG_MARGIN + 64;
      if (row.number !== undefined) {
        text(PNG_MARGIN, y, `${row.number}`, pngFont(SMALL, true), PNG_COLOURS.subtle);
        text(PNG_MARGIN + 40, y, row.symbol, pngFont(SMALL, true), colour);
      } else {
        text(PNG_MARGIN, y, row.symbol, pngFont(SMALL, true), colour);
      }
      text(at, y, row.label, pngFont(SMALL, true), PNG_COLOURS.text);
      text(at + measure(row.label, pngFont(SMALL, true)) + 12, y, row.where, pngFont(SMALL), PNG_COLOURS.muted);
      y += SMALL_H;
      shown.push({ ...(row.number !== undefined ? { number: row.number } : {}), symbol: row.symbol, label: row.label, where: row.where });
    }
    y += 8;
  }

  // The changed places, side by side: the old words struck in red, the new words highlighted in green.
  for (const row of rowsShown) {
    const colour = pngTypeColour(row.type);
    text(PNG_MARGIN, y, `${row.number}`, pngFont(SMALL, true), PNG_COLOURS.subtle);
    text(PNG_MARGIN + 40, y, row.symbol, pngFont(SMALL, true), colour);
    text(PNG_MARGIN + 64, y, row.label, pngFont(BODY, true), PNG_COLOURS.text);
    y += BODY_H;
    text(PNG_MARGIN + 64, y, row.where, pngFont(SMALL), PNG_COLOURS.muted);
    y += SMALL_H;
    if (row.tag) {
      text(PNG_MARGIN + 64, y, row.tag, pngFont(SMALL), PNG_COLOURS.subtle);
      y += SMALL_H;
    }
    for (const [side, parts, sideTag] of [['old', row.old, row.oldTag], ['new', row.new, row.newTag]] as const) {
      if (!parts || !parts.length) continue;
      text(PNG_MARGIN, y, side === 'old' ? 'Old' : 'New', pngFont(TINY), PNG_COLOURS.subtle);
      const x = PNG_MARGIN + SIDE_GUTTER;
      // A moved card's own note, on the side it belongs to ("Moved to Line 30", "Moved from Line
      // 30"): the screen's own words (12.40).
      if (sideTag) {
        text(x, y, sideTag, pngFont(SMALL), PNG_COLOURS.subtle);
        y += SMALL_H;
      }
      const width = PNG_WIDTH - x - PNG_MARGIN;
      for (const line of wrapParts(parts, width * WRAP_SLACK, bodyFont, measure)) {
        for (const piece of line.parts) {
          if (piece.part.op === 'same') text(x + piece.x, y, piece.text, bodyFont, PNG_COLOURS.text);
          else if (piece.part.op === 'old') text(x + piece.x, y, piece.text, bodyFont, PNG_COLOURS.red, { strike: PNG_COLOURS.red });
          else text(x + piece.x, y, piece.text, bodyFont, PNG_COLOURS.green, { background: PNG_COLOURS.greenBg });
        }
        y += BODY_H;
      }
    }
    y += 18;
    shown.push({ number: row.number, symbol: row.symbol, label: row.label, where: row.where });
  }

  // The foot: the cut-off line, so a reader who only sees the bottom knows the picture is cut.
  if (cutLine) {
    text(PNG_MARGIN, y, cutLine, pngFont(SMALL), PNG_COLOURS.muted);
    y += SMALL_H;
  }
  y += PNG_MARGIN / 2;

  return {
    width: PNG_WIDTH,
    height: Math.max(1, Math.min(PNG_MAX_HEIGHT, Math.round(y))),
    ops,
    facts: { changes: shown, cut: cutLine ? { count: cut, line: cutLine } : undefined, boxes, pictures, leftOut },
  };
}
