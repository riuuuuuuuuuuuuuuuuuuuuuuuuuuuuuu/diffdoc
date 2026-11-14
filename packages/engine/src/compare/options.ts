// NAV-7: switches that ignore minor differences. When a switch is on, the
// difference it covers is not reported at all, so the summary counts match
// what is shown (NAV-8). The formatting-only switch arrives with the formats
// that have formatting (Stage 8 plan decision 5), the pixel-noise switch with
// the formats that have pixels.
//
// `sensitivity` is the one image setting (IMG-7): the cut-off for a changed
// pixel. It changes nothing else, not the distance formula.

export interface CompareOptions {
  readonly ignoreSpacing?: boolean;
  readonly ignoreCapitals?: boolean;
  readonly ignorePunctuation?: boolean;
  /**
   * MD and Word: a formatting-only change (a Formatting changed card) is not reported
   * (Stage 8 plan decision 5). A Style changed card stays: it is Major.
   */
  readonly ignoreFormatting?: boolean;
  /**
   * Images only: a pixel counts as changed when its difference (SPEC decision
   * 100: 0 identical, 1 black against white) is more than this, 0 to 1. A
   * higher number ignores more. Left out, the default in
   * `compare/pictures/settings.ts` is used.
   */
  readonly sensitivity?: number;
}

/** A digit. */
const isDigit = (c: string): boolean => c >= '0' && c <= '9';

/**
 * A dot or a comma between two digits is never ignored (Stage 8 plan decision 6): "1.5" against
 * "15" and "1,000" against "1000" are changes, because the mark is part of the number. Every
 * other mark is dropped, as before.
 */
function keepDigitPunctuation(mark: string, at: number, whole: string): string {
  if (mark !== '.' && mark !== ',') return '';
  const before = at > 0 ? whole[at - 1]! : '';
  const after = at + 1 < whole.length ? whole[at + 1]! : '';
  return isDigit(before) && isDigit(after) ? mark : '';
}

/** Text as the switches see it. Two texts with the same key are not a change. */
export function normalizeText(text: string, options: CompareOptions): string {
  let out = text;
  if (options.ignorePunctuation) out = out.replace(/\p{P}/gu, keepDigitPunctuation);
  if (options.ignoreSpacing) out = out.replace(/\s+/gu, ' ').trim();
  if (options.ignoreCapitals) out = out.toLocaleLowerCase('en');
  return out;
}

const ALL_MINOR: CompareOptions = { ignoreSpacing: true, ignoreCapitals: true, ignorePunctuation: true };

/**
 * A text's letters: the same text with every space taken out (Stage 7 Part D, decision 17).
 * Two texts whose letters are the same and whose spaces differ are the same text, when at
 * least one of the two sides was read from a scan.
 */
export function lettersOf(text: string, options: CompareOptions): string {
  return normalizeText(text, options).replace(/\s+/gu, '');
}

/** A change is Minor when only spacing, capitals or punctuation differ (SPEC section 4). */
export function onlyMinorDifferences(a: string, b: string): boolean {
  return normalizeText(a, ALL_MINOR) === normalizeText(b, ALL_MINOR);
}
