// Word structural layout (Stage 6 Part H, SPEC decision 150). A change of a
// section's page orientation or page size is one Page layout changed card at
// "Section N". Margins are read but not compared, tables already compare in
// Stage 4, and exact page layout stays out (ROADMAP Stage 10). Sections are
// paired by order; a section only one file has gets no card, so its text and
// breaks, already reported by Stage 4, are never reported twice (decision 45).

import type { ChangeCard } from '../model/change.ts';
import type { DocumentModel, SectionLayout } from '../model/document.ts';

/** A canonical page: short and long sides (twips) and an orientation derived from width vs height. */
interface Canonical {
  readonly short: number;
  readonly long: number;
  readonly orientation: 'portrait' | 'landscape';
}

/**
 * Orientation is derived from w:pgSz's own width and height, so w:orient (present or absent, any of its two values)
 * never changes the answer. That is what makes the same layout written two ways give no false card: a landscape
 * section written with w:orient absent but width greater than height, and one written with w:orient="landscape",
 * both canonicalise the same way. A section with a missing, non-numeric, negative or absurd width or height is not
 * comparable. The comparer decides the card per decision 150: no valid size in either file is
 * not a change, while exactly one gives a card with "not set" for the missing side.
 */
function canonical(s: SectionLayout): Canonical | undefined {
  const { width, height } = s;
  if (width === undefined || height === undefined || width <= 0 || height <= 0) return undefined;
  return {
    short: Math.min(width, height),
    long: Math.max(width, height),
    orientation: width > height ? 'landscape' : 'portrait',
  };
}

/** Exact twip sizes of the common papers; anything else falls back to its size in points. */
const PAPER: readonly (readonly [number, number, string])[] = [
  [11906, 16838, 'A4'],
  [12240, 15840, 'US Letter'],
  [16838, 23811, 'A3'],
  [8391, 11906, 'A5'],
  [12240, 20160, 'US Legal'],
  [15840, 24480, 'US Tabloid'],
];

function sizeName(c: Canonical): string {
  const named = PAPER.find(([short, long]) => short === c.short && long === c.long);
  return named?.[2] ?? `${Math.round(c.short / 20)} × ${Math.round(c.long / 20)} pt`;
}

const orientationWord = (c: Canonical) => c.orientation === 'portrait' ? 'Portrait' : 'Landscape';

/** The card's old and new values name only what changed: "Portrait", "A4", or both ("A4 Portrait"). */
function value(c: Canonical, sizeChanged: boolean, orientationChanged: boolean): string {
  const words: string[] = [];
  if (sizeChanged) words.push(sizeName(c));
  if (orientationChanged) words.push(orientationWord(c));
  return words.join(' ');
}

/** One Page layout changed card per paired section whose canonical page differs (decision 150). */
export function compareSectionLayout(oldDoc: DocumentModel, newDoc: DocumentModel): ChangeCard[] {
  const oldSections = oldDoc.sections ?? [];
  const newSections = newDoc.sections ?? [];
  const cards: ChangeCard[] = [];
  const shared = Math.min(oldSections.length, newSections.length);
  for (let i = 0; i < shared; i++) {
    const oldC = canonical(oldSections[i]!);
    const newC = canonical(newSections[i]!);
    // Decision 150: no valid size in either file is not a change; exactly one valid size is one
    // card, with "not set" for the side whose page size is missing (no longer a silent miss).
    if (!oldC && !newC) continue;
    let oldValue: string;
    let newValue: string;
    if (!oldC || !newC) {
      oldValue = oldC ? value(oldC, true, true) : 'not set';
      newValue = newC ? value(newC, true, true) : 'not set';
    } else {
      const sizeChanged = oldC.short !== newC.short || oldC.long !== newC.long;
      const orientationChanged = oldC.orientation !== newC.orientation;
      if (!sizeChanged && !orientationChanged) continue;
      oldValue = value(oldC, sizeChanged, orientationChanged);
      newValue = value(newC, sizeChanged, orientationChanged);
    }
    cards.push({
      type: 'Modified', label: 'Page layout changed', contentType: 'Page', significance: 'Major',
      location: { kind: 'section', section: i + 1 }, oldValue, newValue,
    });
  }
  return cards;
}
