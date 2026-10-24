// What the picture views need from an image comparison besides the files themselves (Part F1): where the
// old picture sits in the new one. Plain numbers, so it crosses to the page; no pixels.

import type { PictureComparison } from '../compare/pictures/compare.ts';
import type { ImageModel } from '../model/picture.ts';
import { readFacts } from '../readers/raster/facts.ts';
import type { PictureInfo } from './protocol.ts';

/** The picture's real width over its compared width: 1, unless it was reduced to fit the 50 megapixel limit (decision 99). */
const realOver = (picture: ImageModel) => (picture.details.dimensions?.width ?? picture.pixels.width) / picture.pixels.width;

/**
 * The accepted move (Part D) in the pictures' real pixels, for the views. The comparison measured it in
 * compared pixels, which differ from real ones only for a reduced picture. None when the pictures were
 * not moved: the views then use the canvas-ratio frame the comparison used.
 */
export function pictureInfo(oldPicture: ImageModel, newPicture: ImageModel, comparison: PictureComparison): PictureInfo {
  const move = comparison.alignment?.toNew;
  if (!move) return {};
  // real new = (compared new) * newScale; compared old = (real old) / oldScale.
  const k = realOver(newPicture) / realOver(oldPicture);
  return { toNew: { a: move.a * k, b: move.b * k, tx: move.tx * realOver(newPicture), ty: move.ty * realOver(newPicture) } };
}

/**
 * The upright pixels of each picture whose file carries an orientation tag (never for an untagged one: the original
 * file is shown then). Copies, because the worker keeps the decoded pictures for the slider.
 */
export function uprightPictures(oldPicture: ImageModel, newPicture: ImageModel, oldBytes: Uint8Array, newBytes: Uint8Array): PictureInfo['upright'] {
  const copy = (picture: ImageModel, bytes: Uint8Array) => (readFacts(bytes, picture.format).orientation > 1
    ? { ...picture.pixels, data: picture.pixels.data.slice() } : undefined);
  const [o, n] = [copy(oldPicture, oldBytes), copy(newPicture, newBytes)];
  return o || n ? { ...(o ? { old: o } : {}), ...(n ? { new: n } : {}) } : undefined;
}
