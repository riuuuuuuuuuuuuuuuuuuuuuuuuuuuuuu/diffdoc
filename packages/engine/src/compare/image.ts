// The image comparer (SPEC 3.8, IMG-3, IMG-4): the picture comparison's
// findings as Area added, Area removed and Area changed cards, numbered in
// reading order, each with a crop from the old and the new picture.
//
// An area card is Major: no "ignore minor differences" switch covers pixels
// (the sensitivity slider of Part E decides what counts as changed instead).

import type { ChangeCard } from '../model/change.ts';
import type { ImageModel } from '../model/picture.ts';
import { comparePictures, type PictureComparison, type PictureFinding } from './pictures/compare.ts';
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

/** Compare the pixels of two pictures. The cards come in area order. */
export function compareImagePixels(
  oldPicture: ImageModel, newPicture: ImageModel, checkCancel?: () => void,
): { readonly cards: ChangeCard[]; readonly comparison: PictureComparison } {
  const comparison = comparePictures(oldPicture.pixels, newPicture.pixels, {
    oldSize: oldPicture.details.dimensions ?? oldPicture.pixels,
    newSize: newPicture.details.dimensions ?? newPicture.pixels,
    colourInBlocks: oldPicture.format === 'jpg' || newPicture.format === 'jpg',
    ...(checkCancel ? { checkCancel } : {}),
  });
  return { cards: comparison.findings.map((f) => card(f, oldPicture, newPicture)), comparison };
}
