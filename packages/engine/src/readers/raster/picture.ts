// The steps every image reader ends with, once its decoder has given 8-bit
// RGBA: colours to sRGB (decision 97), reduction over 50 megapixels
// (decision 99), then the orientation tag (decision 98). Reduction comes
// before turning upright, so a quarter turn never copies a picture of more
// than 50 megapixels; the two steps give the same picture in either order.

import type { Raster, Size } from '../../model/file.ts';
import { convertToSrgb } from './icc.ts';
import { applyOrientation, swapsSides, type Orientation } from './orientation.ts';
import { reduce, reducedSize } from './reduce.ts';

export interface FinishedPicture {
  /** Upright, sRGB, at most 50 megapixels. */
  readonly pixels: Raster;
  /** The real upright size, which File details and Dimensions changed show. */
  readonly size: Size;
  /** The real upright size, set only when the picture was reduced. */
  readonly reducedFrom?: Size;
}

/** What each image reader gives: the finished picture, and whether the file is animated (decision 91: only its first frame is here). */
export interface OpenedPicture extends FinishedPicture {
  readonly animated: boolean;
}

export function finishPicture(decoded: Raster, orientation: Orientation, icc: Uint8Array | undefined): FinishedPicture {
  convertToSrgb(decoded, icc);
  const target = reducedSize(decoded);
  const pixels = applyOrientation(target ? reduce(decoded, target) : decoded, orientation);
  const size = swapsSides(orientation) ? { width: decoded.height, height: decoded.width } : { width: decoded.width, height: decoded.height };
  return target ? { pixels, size, reducedFrom: size } : { pixels, size };
}
