// The repeated-replacement group (Stage 8 Part C, plan decision 2, SPEC decision 167).
//
// Two or more Modified text-bearing cards whose whole change is the same words
// removed and the same words added share one group. The words are exact and
// case-sensitive; the spacing between them does not matter. A card that is
// already in a group keeps that group.
//
// The group is by the whole change: two cards share a group only when their
// whole change is identical. A card with the swap and another edit beside it
// has other words removed and added, so it is a different change and shares no
// group with the plain swaps; two cards with exactly the same mixture of the
// swap and another edit do share a group, of their own.
//
// The group is a display device: the summary still counts every card (SPEC
// section 4). This is a last pass over the cards of a comparison.

import type { ChangeCard, GroupId, WordPart } from '../model/change.ts';
import type { CompareOptions } from './options.ts';
import { diffWords, tokenize } from './words.ts';
import { refOf, withRef } from './refs.ts';

/** What went and what came, as words: exact, case-sensitive, spacing evened out. */
export interface Swap {
  readonly removed: readonly string[];
  readonly added: readonly string[];
}

/** The words of a text, without the spaces between them. */
function wordsOf(text: string): string[] {
  return tokenize(text).filter((token) => !/^\s+$/u.test(token));
}

/** The words a diff removed and added. */
function wordsOfDiff(parts: readonly WordPart[]): { removed: string[]; added: string[] } {
  return {
    removed: parts.filter((p) => p.op === 'removed').flatMap((p) => wordsOf(p.text)),
    added: parts.filter((p) => p.op === 'added').flatMap((p) => wordsOf(p.text)),
  };
}

/**
 * The swap of one card: the words its whole change removed and added.
 * Undefined for a card that carries no words, and for a card that only added
 * or only removed (that is not a replacement).
 */
export function swapOf(card: ChangeCard, options: CompareOptions = {}): Swap | undefined {
  if (card.type !== 'Modified') return undefined;
  if (card.label === 'Table row changed') {
    // A table row changed names the cells that differ (SPEC 3.3). The swap of the
    // row is the swap of all of its changed cells, in order.
    const removed: string[] = [];
    const added: string[] = [];
    for (const cell of card.detail.cells) {
      const diff = wordsOfDiff(diffWords(cell.oldValue, cell.newValue, options));
      removed.push(...diff.removed);
      added.push(...diff.added);
    }
    return removed.length && added.length ? { removed, added } : undefined;
  }
  const words = cardWords(card);
  if (!words) return undefined;
  const diff = wordsOfDiff(words);
  return diff.removed.length && diff.added.length ? diff : undefined;
}

/** The words of a card that carries them, or undefined for a card that does not. */
function cardWords(card: ChangeCard): readonly WordPart[] | undefined {
  switch (card.label) {
    // Text changed (SPEC 3.1, and the text of an SVG element in 3.9), Heading
    // changed, List item changed (3.1), Header changed and Footer changed (3.6).
    case 'Text changed':
    case 'Line changed':
    case 'Heading changed':
    case 'List item changed':
    case 'Header changed':
    case 'Footer changed':
      return card.detail.words;
    default:
      return undefined;
  }
}

/** How the name of the group of a swap starts. */
const SWAP_GROUP = 'swap: ';

/** The name of the group of a swap: the words that went and the words that came. */
const groupName = (swap: Swap): GroupId => `${SWAP_GROUP}${swap.removed.join(' ')} → ${swap.added.join(' ')}` as GroupId;

/**
 * Whether a group is the group of a repeated swap (SPEC decision 167 (g)), which the change list
 * shows as one row of places (Stage 8 Part E2, decision 174). Display only.
 */
export const isSwapGroup = (group: GroupId | undefined): boolean => group !== undefined && group.startsWith(SWAP_GROUP);

/**
 * The repeated-replacement group over the cards of a comparison (plan decision 2):
 * cards whose whole change is the same swap share one group. Cards that are
 * already in a group keep it, and a swap that happens once is not a group.
 * The cards keep their order and their places; the summary counts them all.
 */
export function groupRepeatedSwaps(cards: readonly ChangeCard[], options: CompareOptions = {}): ChangeCard[] {
  const swaps = new Map<string, { swap: Swap; cards: ChangeCard[] }>();
  for (const card of cards) {
    if (card.group !== undefined) continue; // a card already in a group keeps its group
    const swap = swapOf(card, options);
    if (!swap) continue;
    const key = JSON.stringify([swap.removed, swap.added]);
    const found = swaps.get(key);
    if (found) found.cards.push(card);
    else swaps.set(key, { swap, cards: [card] });
  }
  const groupOf = new Map<ChangeCard, GroupId>();
  for (const { swap, cards: members } of swaps.values()) {
    if (members.length < 2) continue; // one swap on its own is not a group
    for (const card of members) groupOf.set(card, groupName(swap));
  }
  return cards.map((card) => {
    const group = groupOf.get(card);
    if (group === undefined) return card;
    // The card is copied to carry its group, so its place in the document views (refs.ts) goes
    // with it: without it a Word or PDF card of a swap had no place in Side by Side, Redline or
    // Text View (Stage 8 Part F, found in the docx-20 gap). The card itself is unchanged.
    const copy = { ...card, group } as ChangeCard;
    const ref = refOf(card);
    return ref ? withRef(copy, ref) : copy;
  });
}
