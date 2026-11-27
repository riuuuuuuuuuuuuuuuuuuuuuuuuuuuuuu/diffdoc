// Stage 12 Part E4: the size rule of the syntax colours.
//
// The owner's answer of 2026-11-27, decision 12.15, word for word:
//
//   "12.15 Files read by the line reader are compared up to 1 MB each (not 10 MB). The syntax
//   colours are drawn only when BOTH files of the pair are 100 KB or less; a bigger pair is
//   drawn without colours, with one quiet line above the view: 'Colours are off for files over
//   100 KB, so the view stays fast.'"
//
// So the highlighter is not loaded and not run when either file of the pair is over 100 KB: the
// colours are most of the time of a big code pair (the measurements are in
// review-shots/s12-e3.md), and the view stays fast without them.

/**
 * The size above which the syntax colours are not drawn: 100 KB, as 102,400 bytes.
 *
 * The rule is the owner's own: BOTH files of the pair must be this size or smaller for the
 * colours to be drawn, so one big file is enough to turn them off.
 */
export const COLOURS_MAX_BYTES = 102_400;

/**
 * Whether the syntax colours are drawn for this pair: both files must be 100 KB or less
 * (decision 12.15).
 */
export const coloursAllowed = (oldBytes: number, newBytes: number): boolean =>
  oldBytes <= COLOURS_MAX_BYTES && newBytes <= COLOURS_MAX_BYTES;
