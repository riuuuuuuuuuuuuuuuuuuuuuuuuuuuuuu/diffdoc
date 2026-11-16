// The numbered boxes of the area cards (IMG-3): Area removed on the old picture, Area added and Area
// changed on the new one. The picture views draw them, and the PNG export draws the same boxes.
import type { AreaCard, ChangeCard } from '@diffdoc/engine';
import type { PictureBox } from './PictureView.tsx';

/** Whether a card is one of the area cards. */
export const isAreaCard = (card: ChangeCard): card is AreaCard =>
  card.label === 'Area added' || card.label === 'Area removed' || card.label === 'Area changed';

/** The numbered boxes of the area cards, in the order of the changes. */
export function pictureBoxes(changes: readonly ChangeCard[]): PictureBox[] {
  return changes.flatMap((card, id) => (isAreaCard(card)
    ? [{ id, number: card.location.area, type: card.type, side: card.label === 'Area removed' ? 'old' : 'new', box: card.detail.box } as const] : []));
}
