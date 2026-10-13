// The location line of a change-list card (Stage 4 decision 86): the card's
// location, a move's old place first, and "(runs throughout)" on a Header or
// Footer card whose data says it runs throughout (decision 85). Display only.

import type { ChangeCard } from '../model/change.ts';
import { formatLocation } from '../model/location.ts';

export const RUNS_THROUGHOUT = ' (runs throughout)';

export function cardWhere(card: ChangeCard): string {
  const at = formatLocation(card.location);
  const place = card.oldLocation ? `${formatLocation(card.oldLocation)} → ${at}` : at;
  const detail = 'detail' in card ? (card.detail as { runsThroughout?: boolean } | undefined) : undefined;
  return detail?.runsThroughout === true ? place + RUNS_THROUGHOUT : place;
}
