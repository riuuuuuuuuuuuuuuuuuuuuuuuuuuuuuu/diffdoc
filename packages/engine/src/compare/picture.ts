// What a picture file says about itself, as change cards (SPEC 3.8, 3.11,
// Stage 5 decisions 93 and 98; plan 3.9). No pixels here.
//
// Order of the whole-file cards: Format, Dimensions, Resolution, then Metadata
// by property name. Format, Dimensions and Resolution are Major (Rivon's
// answer in Part B2: no "ignore minor differences" switch covers them).
// Every Metadata changed card is Minor, and they share one group (decision 93).

import type { ChangeCard, GroupId } from '../model/change.ts';
import type { FileDetails } from '../model/file.ts';
import type { ImageModel } from '../model/picture.ts';

const wholeFile = { kind: 'wholeFile' } as const;
const METADATA_GROUP = 'image-metadata' as GroupId;

/** "800 × 600". */
export const sizeText = (d: FileDetails): string | undefined => (d.dimensions ? `${d.dimensions.width} × ${d.dimensions.height}` : undefined);

/** "72 DPI", or "300 × 150 DPI" when the two directions differ. */
export function resolutionText(resolution: { readonly x: number; readonly y: number }): string {
  return resolution.x === resolution.y ? `${resolution.x} DPI` : `${resolution.x} × ${resolution.y} DPI`;
}

export function comparePictureFacts(oldPicture: ImageModel, newPicture: ImageModel): ChangeCard[] {
  const cards: ChangeCard[] = [];
  if (oldPicture.format !== newPicture.format) {
    cards.push({
      type: 'Modified', label: 'Format changed', contentType: 'Metadata', significance: 'Major', location: wholeFile,
      oldValue: oldPicture.format.toUpperCase(), newValue: newPicture.format.toUpperCase(),
    });
  }
  const [oldSize, newSize] = [sizeText(oldPicture.details), sizeText(newPicture.details)];
  if (oldSize !== newSize) {
    cards.push({
      type: 'Modified', label: 'Dimensions changed', contentType: 'Metadata', significance: 'Major', location: wholeFile,
      ...(oldSize !== undefined ? { oldValue: oldSize } : {}), ...(newSize !== undefined ? { newValue: newSize } : {}),
    });
  }
  // DPI on one side only is not a change (decision 93): File details shows "Unknown".
  const [oldDpi, newDpi] = [oldPicture.details.resolution, newPicture.details.resolution];
  if (oldDpi && newDpi && (oldDpi.x !== newDpi.x || oldDpi.y !== newDpi.y)) {
    cards.push({
      type: 'Modified', label: 'Resolution changed', contentType: 'Metadata', significance: 'Major', location: wholeFile,
      oldValue: resolutionText(oldDpi), newValue: resolutionText(newDpi),
    });
  }
  const names = [...new Set([...Object.keys(oldPicture.metadata), ...Object.keys(newPicture.metadata)])].sort();
  for (const property of names) {
    const [oldValue, newValue] = [oldPicture.metadata[property], newPicture.metadata[property]];
    if (oldValue === newValue) continue;
    // A listed field on one side only is a change, with only that side's value filled.
    cards.push({
      type: 'Modified', label: 'Metadata changed', contentType: 'Metadata', significance: 'Minor', group: METADATA_GROUP,
      location: wholeFile, detail: { property },
      ...(oldValue !== undefined ? { oldValue } : {}), ...(newValue !== undefined ? { newValue } : {}),
    });
  }
  return cards;
}
