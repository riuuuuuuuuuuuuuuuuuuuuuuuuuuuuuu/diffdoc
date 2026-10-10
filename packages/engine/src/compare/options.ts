// NAV-7: switches that ignore minor differences. When a switch is on, the
// difference it covers is not reported at all, so the summary counts match
// what is shown (NAV-8). Formatting-only and pixel-noise switches arrive with
// the formats that have formatting and pixels.

export interface CompareOptions {
  readonly ignoreSpacing?: boolean;
  readonly ignoreCapitals?: boolean;
  readonly ignorePunctuation?: boolean;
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

/** A change is Minor when only spacing, capitals or punctuation differ (SPEC section 4). */
export function onlyMinorDifferences(a: string, b: string): boolean {
  return normalizeText(a, ALL_MINOR) === normalizeText(b, ALL_MINOR);
}
