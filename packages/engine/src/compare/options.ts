// NAV-7: switches that ignore minor differences. When a switch is on, the
// difference it covers is not reported at all, so the summary counts match
// what is shown (NAV-8). Formatting-only and pixel-noise switches arrive with
// the formats that have formatting and pixels.
//
// `sensitivity` is the one image setting (IMG-7): the cut-off for a changed
// pixel. It changes nothing else, not the distance formula.

export interface CompareOptions {
  readonly ignoreSpacing?: boolean;
  readonly ignoreCapitals?: boolean;
  readonly ignorePunctuation?: boolean;
  /**
   * Images only: a pixel counts as changed when its difference (SPEC decision
   * 100: 0 identical, 1 black against white) is more than this, 0 to 1. A
   * higher number ignores more. Left out, the default in
   * `compare/pictures/settings.ts` is used.
   */
  readonly sensitivity?: number;
}

/** Text as the switches see it. Two texts with the same key are not a change. */
export function normalizeText(text: string, options: CompareOptions): string {
  let out = text;
  if (options.ignorePunctuation) out = out.replace(/\p{P}/gu, '');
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
