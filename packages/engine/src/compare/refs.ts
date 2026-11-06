// Which blocks a change card is about, for the document views only (click to
// jump, NAV-1). Comparers record it here as they write each card; nothing in
// a card changes, and cards never carry it outside the engine.

import type { ChangeCard } from '../model/change.ts';

export interface CardRef {
  /** Index of the block among the file's text blocks and tables, in story order. */
  readonly old?: number;
  readonly new?: number;
  /** Table rows, counted from 0, in the old and new table. */
  readonly oldRow?: number;
  readonly newRow?: number;
  /** A Word picture card (decision 149): the picture's index among the pictures of the story, in order. */
  readonly oldImage?: number;
  readonly newImage?: number;
  /** A header or footer card: which band. */
  readonly band?: string;
}

const refs = new WeakMap<ChangeCard, CardRef>();

export function withRef<C extends ChangeCard>(card: C, ref: CardRef): C {
  refs.set(card, ref);
  return card;
}

export const refOf = (card: ChangeCard): CardRef | undefined => refs.get(card);
