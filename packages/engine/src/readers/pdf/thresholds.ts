// Every threshold the PDF reader uses to turn positioned text into lines,
// columns, paragraphs, headers and footers (SPEC Stage 4 decisions 73 to 76 and 88).
// Sizes are shares of the font size, steps are shares of the page's normal
// line step, and bands are shares of the page height.

/** Two pieces of text whose baselines are closer than this share of the font size are on one line. */
export const SAME_LINE = 0.2;

/** A gap between two pieces of one line wider than this share of the font size is a space between words. */
export const WORD_GAP = 0.15;

/**
 * A gap between two pieces on one baseline wider than this share of the font
 * size splits them into separate lines: they are side by side in different
 * columns, not words of one line. Word spaces, even in justified text, stay
 * well under one em (about a quarter to a half of it); gutters are an em or
 * more (pdf-03's is about 13 points for 12-point text). A gutter narrower than
 * an em is not seen (decision 79).
 */
export const LINE_SPLIT_GAP = 1.0;

/**
 * Text whose font is smaller than this share of the line's font, and which
 * sits within RAISED_REACH of the line's baseline, belongs to that line:
 * footnote markers, superscripts and subscripts.
 */
export const SMALL_TEXT = 0.85;
export const RAISED_REACH = 0.6;

/**
 * A vertical strip with no text, at least this share of the page's typical
 * font size wide (one em, as LINE_SPLIT_GAP), running through every line of a region, splits the region
 * into columns. A column needs at least MIN_COLUMN_LINES lines, so a stray
 * short line never becomes a column of its own.
 */
export const COLUMN_GAP = 1.0;
export const MIN_COLUMN_LINES = 2;

/**
 * A step from one line's baseline to the next bigger than this share of the
 * normal line step for the upper line's font size is a paragraph break (and,
 * against the body text's step, a place a region may be cut horizontally,
 * e.g. under a full-width title).
 */
export const PARAGRAPH_GAP = 1.4;

/**
 * The normal line step of each font size is measured from steps between
 * STEP_RANGE times the font size (closer is an overlap, further is a gap),
 * between lines with that size and the same left edge. Steps within
 * STEP_CLUSTER of each other form a group; the lowest group with at least
 * MIN_STEPS steps is the normal step. Without one, DEFAULT_STEP times the
 * font size (single spacing) is used (decision 88).
 */
export const STEP_RANGE = [0.8, 3] as const;
export const STEP_CLUSTER = 0.1;
export const MIN_STEPS = 3;
export const DEFAULT_STEP = 1.25;

/**
 * A line whose font size (the size of most of its characters) differs from
 * the line above by more than this share of the upper line's size starts a
 * paragraph: headings, titles and small labels stand alone (decision 88).
 */
export const SIZE_CHANGE = 0.1;

/**
 * A line starting with a bullet starts a paragraph, and the bullet is dropped
 * from its text (decision 88). A Unicode or private-use bullet is one on its
 * own, in any font. A letter is a bullet only when ALL hold: its font differs
 * from every other item on the line; its size is within BULLET_SIZE times the
 * line's text size; the gap to the next item is within BULLET_GAP times that
 * size; and the same character in the same font starts at least
 * BULLET_MIN_LINES lines of the document at one left edge (within
 * EDGE_TOLERANCE points).
 */
export const BULLET_GLYPHS: readonly string[] = ['•', '◦', '▪', '■', '□', '●', '○', '‣', '⁃', '·'];
export const BULLET_PRIVATE_USE: readonly string[] = ['\uF0B7', '\uF0A7', '\uF076', '\uF0D8'];
export const BULLET_SIZE = [0.85, 1.35] as const;
export const BULLET_GAP = [0.3, 2.5] as const;
export const BULLET_MIN_LINES = 2;
export const EDGE_TOLERANCE = 0.5;

/** A line starting further right than the line above by more than this share of the font size starts a paragraph (an indent). */
export const INDENT = 1.0;

/** Headers sit in the top share and footers in the bottom share of the page height. */
export const HEADER_BAND = 0.1;

/** A line is a header or footer when its text repeats in its band on at least this share of the pages, and on at least HEADER_MIN_PAGES pages. */
export const HEADER_SHARE = 0.5;
export const HEADER_MIN_PAGES = 2;

/**
 * A paragraph's last line counts as running to the end of the line when it is
 * at least this share of the widest line around it: then, without a full stop
 * or similar, the paragraph runs on past a page or column break.
 */
export const FULL_LINE = 0.85;
