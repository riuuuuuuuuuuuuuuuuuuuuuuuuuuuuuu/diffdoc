// The image comparer (SPEC 3.8, IMG-3, IMG-4): the picture comparison's
// accepted move as Image shifted, Image scaled and Image rotated, then its
// findings as Area added, Area removed and Area changed cards, numbered in
// reading order, each with a crop from the old and the new picture.
//
// The move is rounded (plan 3.8): the shift to whole pixels of the old
// picture, the scale to a whole percent, the turn to a whole degree. A card is
// made only when the rounded value is not 0, 100% or 0°.
//
// Every card here is Major: no "ignore minor differences" switch covers pixels
// (the sensitivity slider of Part E decides what counts as changed instead).

import type { ChangeCard } from '../model/change.ts';
import type { ImageModel } from '../model/picture.ts';
import type { Alignment } from './pictures/align.ts';
import { comparePictures, regroupPictures, type PictureComparison, type PictureFinding, type PictureOptions } from './pictures/compare.ts';
import { crop } from './pictures/crop.ts';

function card(f: PictureFinding, oldPicture: ImageModel, newPicture: ImageModel): ChangeCard {
  const crops = { old: crop(oldPicture.pixels, f.oldRegion), new: crop(newPicture.pixels, f.newRegion) };
  const location = { kind: 'area', area: f.number, position: f.position } as const;
  const common = { contentType: 'Image', significance: 'Major', location } as const;
  switch (f.kind) {
    case 'added': return { type: 'Added', label: 'Area added', ...common, detail: { box: f.newBox, crops } };
    // Removed content points into the old picture (answer-key conventions).
    case 'removed': return { type: 'Removed', label: 'Area removed', ...common, detail: { box: f.oldBox, crops } };
    case 'changed': return { type: 'Modified', label: 'Area changed', ...common, detail: { box: f.newBox, crops } };
  }
}

/** Image shifted, scaled and rotated, in that order, for a move; shift in the old picture's real pixels. */
function moveCards(move: Alignment, oldPicture: ImageModel): ChangeCard[] {
  const cards: ChangeCard[] = [];
  const common = { type: 'Modified', contentType: 'Image', significance: 'Major', location: { kind: 'wholeFile' } } as const;
  const real = oldPicture.details.dimensions ?? oldPicture.pixels;
  // + 0 turns -0 into 0.
  const dx = Math.round((move.dx * real.width) / oldPicture.pixels.width) + 0;
  const dy = Math.round((move.dy * real.height) / oldPicture.pixels.height) + 0;
  if (dx !== 0 || dy !== 0) cards.push({ ...common, label: 'Image shifted', detail: { dx, dy } });
  const percent = Math.round(move.scale * 100);
  if (percent !== 100) cards.push({ ...common, label: 'Image scaled', detail: { percent } });
  const degrees = Math.round(move.degrees);
  // A half turn either way is 180° clockwise.
  if (degrees !== 0) {
    cards.push({ ...common, label: 'Image rotated', detail: { degrees: Math.abs(degrees), direction: degrees > 0 || degrees === -180 ? 'clockwise' : 'anticlockwise' } });
  }
  return cards;
}

function pictureOptions(oldPicture: ImageModel, newPicture: ImageModel, checkCancel?: () => void, sensitivity?: number): PictureOptions {
  return {
    oldSize: oldPicture.details.dimensions ?? oldPicture.pixels,
    newSize: newPicture.details.dimensions ?? newPicture.pixels,
    colourInBlocks: oldPicture.format === 'jpg' || newPicture.format === 'jpg',
    ...(checkCancel ? { checkCancel } : {}),
    ...(sensitivity !== undefined ? { sensitivity } : {}),
  };
}

/** The cards of a pixel comparison, in order: the move, then the areas. */
function pixelCards(oldPicture: ImageModel, newPicture: ImageModel, comparison: PictureComparison): ChangeCard[] {
  const moved = comparison.alignment ? moveCards(comparison.alignment, oldPicture) : [];
  return [...moved, ...comparison.findings.map((f) => card(f, oldPicture, newPicture))];
}

/** Compare the pixels of two pictures. The cards come in this order: the move, then the areas. */
export function compareImagePixels(
  oldPicture: ImageModel, newPicture: ImageModel, checkCancel?: () => void, sensitivity?: number,
): { readonly cards: ChangeCard[]; readonly comparison: PictureComparison } {
  const comparison = comparePictures(oldPicture.pixels, newPicture.pixels, pictureOptions(oldPicture, newPicture, checkCancel, sensitivity));
  return { cards: pixelCards(oldPicture, newPicture, comparison), comparison };
}

/** The same cards at another cut-off, from the kept comparison: no decoding, alignment or measuring (plan 3.12). */
export function regroupImagePixels(
  oldPicture: ImageModel, newPicture: ImageModel, comparison: PictureComparison, sensitivity: number, checkCancel?: () => void,
): { readonly cards: ChangeCard[]; readonly comparison: PictureComparison } {
  const next = regroupPictures(oldPicture.pixels, newPicture.pixels, comparison, pictureOptions(oldPicture, newPicture, checkCancel, sensitivity));
  return { cards: pixelCards(oldPicture, newPicture, next), comparison: next };
}
