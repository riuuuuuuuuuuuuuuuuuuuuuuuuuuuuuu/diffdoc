// The shared language for image files and SVG files.

import type { FileDetails, RasterFormat, Raster, Size } from './file.ts';

export interface ImageModel {
  readonly kind: 'image';
  readonly format: RasterFormat;
  readonly details: FileDetails;
  /** Already turned the right way up from its stored orientation (IMG-2). */
  readonly pixels: Raster;
  /** Camera, date and other stored information (3.8). The orientation tag is consumed, never listed. */
  readonly metadata: Readonly<Record<string, string>>;
  /** Set when the image was over 50 megapixels and compared at reduced size (section 7). */
  readonly reducedFrom?: Size;
}

/** One element of a cleaned SVG (SVG-1): no scripts, no outside references. */
export interface SvgElement {
  readonly tag: string;
  readonly id?: string;
  readonly attributes: Readonly<Record<string, string>>;
  /** Text content, for text elements. */
  readonly text?: string;
  readonly children: readonly SvgElement[];
}

export interface SvgModel {
  readonly kind: 'svg';
  readonly details: FileDetails;
  /** The cleaned element tree, compared inside the file (SVG-2). */
  readonly root: SvgElement;
  /** The cleaned SVG as text. The page draws this from a blob URL, never the user's file (decision 137). */
  readonly cleaned: string;
  /** The SVG's own size in user units: its viewBox, or its width and height. */
  readonly size?: Size;
  /** The cleaned SVG drawn as a picture, compared by the image engine (SVG-3). Absent until Part K draws it. */
  readonly picture?: Raster;
}
