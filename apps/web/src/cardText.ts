// The wording of a change card, in one place (Stage 9 Part B, plan section 3): the symbol of its
// type, the detail line under its location, its markers and the "Unsure" line. The change list on
// the screen and every export use these, so the screen and the exports can never word a card
// differently. Moved out of Result.tsx word for word; nothing on the screen changed.
import { MESSAGES, cardWhere, isSwapGroup, swapOf, type ChangeCard, type CompareOptions, type Marker } from '@diffdoc/engine';

/** SPEC section 2: the type as a symbol as well as a colour. */
export const SYMBOL: Record<ChangeCard['type'], string> = { Added: '+', Removed: '−', Modified: '~' };

/**
 * What a Style changed or Formatting changed card changed, in words: the
 * wording is the same, so the document view draws no mark for it (3.2).
 */
export function explain(card: ChangeCard): string | undefined {
  if (card.label === 'Style changed') return `${card.detail.oldStyle} → ${card.detail.newStyle}`;
  if (card.label === 'Formatting changed') {
    const property = card.detail.property;
    return `${property[0]!.toUpperCase()}${property.slice(1)} changed: “${card.detail.text}”`;
  }
  return amount(card);
}

/**
 * How far a whole picture moved, or how its canvas changed (decisions 109 and 128(b)): "120 px up", "16 px right and
 * 8 px down", "125%", "90° clockwise", "800 × 600 → 400 × 300". The engine has already rounded them (decision 109).
 */
export function amount(card: ChangeCard): string | undefined {
  if (card.label === 'Image shifted') {
    const { dx, dy } = card.detail;
    return [dx && `${Math.abs(dx)} px ${dx > 0 ? 'right' : 'left'}`, dy && `${Math.abs(dy)} px ${dy > 0 ? 'down' : 'up'}`].filter(Boolean).join(' and ');
  }
  if (card.label === 'Image scaled') return `${card.detail.percent}%`;
  if (card.label === 'Image rotated') return `${card.detail.degrees}° ${card.detail.direction}`;
  if (card.label === 'Dimensions changed') return card.oldValue && card.newValue ? `${card.oldValue} → ${card.newValue}` : undefined;
  // A PDF page's new size (SPEC decision 147): "595 × 842 pt → 612 × 792 pt". Display only.
  if (card.label === 'Page layout changed') return card.oldValue && card.newValue ? `${card.oldValue} → ${card.newValue}` : undefined;
  return undefined;
}

/**
 * The detail line of a card in the change list, under its location: a Metadata changed card names
 * its field (decision 93), so the fields of a group can be told apart; any other card says what
 * changed when its words do not (Style, Formatting, a whole picture's move, a size).
 */
export const detailLine = (card: ChangeCard): string | undefined =>
  (card.label === 'Metadata changed' ? card.detail.property : explain(card));

/** The markers of a card (SPEC 3.10), as words: "Read from a scan" and "Unsure". */
export const markersOfCard = (card: ChangeCard): readonly Marker[] => card.markers ?? [];

/** The markers of the cards at `indexes`, in the order they first appear (a paragraph, a group). */
export function markersOf(changes: readonly ChangeCard[], indexes: readonly number[]): Marker[] {
  const out: Marker[] = [];
  for (const index of indexes) {
    for (const marker of changes[index]?.markers ?? []) if (!out.includes(marker)) out.push(marker);
  }
  return out;
}

/** A card marked "Unsure" says why, in one short line (decision 155 (b)); any other card has no such line. */
export const unsureLine = (markers: readonly Marker[]): string | undefined =>
  (markers.includes(MESSAGES.markerUnsure) ? MESSAGES.unsureReason : undefined);

/** The location line of a card: its location, a move's old place first, "(runs throughout)" (decision 86). */
export const whereLine = (card: ChangeCard): string => cardWhere(card);

/**
 * The words of a group's row (decisions 128 (c), 152 (c) and 174): a repeated swap names each label
 * its cards carry, in list order, and the number of places ("Text changed · 12 places"), then the
 * swap in words ("“Q4” → “Q1”"); a Metadata changed group names its number of fields; any other
 * group names the first card's label and the number of cards. `options`: the options the result on
 * screen was compared with, so the swap is found as the engine grouped it.
 */
export function groupWords(changes: readonly ChangeCard[], members: readonly number[], options: CompareOptions): { label: string; swap: string | undefined } {
  const card = changes[members[0]!]!, count = members.length;
  const swap = isSwapGroup(card.group) ? swapOf(card, options) : undefined;
  const labels = members.map((k) => changes[k]!.label).filter((l, k, all) => all.indexOf(l) === k);
  const label = swap ? MESSAGES.groupPlaces(labels, count)
    : card.label === 'Metadata changed' ? `Metadata changed · ${count} fields`
    : `${card.label} · ${count} ${count === 1 ? 'change' : 'changes'}`;
  return { label, swap: swap ? MESSAGES.swapWords(swap.removed, swap.added) : undefined };
}
