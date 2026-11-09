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

/**
 * How the pixels of a drawn SVG map back to the file's own units (Stage 6
 * decision 8). The file's units are the viewBox's units, or the canvas's own
 * pixels when the file has no viewBox. An area's box is given in those units,
 * so it means the same thing whatever size the drawing was made at.
 */
export interface SvgMapping {
  /** The pixels one unit of the file is worth. */
  readonly scaleX: number;
  readonly scaleY: number;
  /** Where the file's origin sits in the drawn picture. */
  readonly offsetX: number;
  readonly offsetY: number;
}

/** What the page draws for an SVG pair (Stage 6 Part K, decision 137): the cleaned text of each side. */
export interface PictureDraw {
  /** The old file's cleaned text, with the root's size set to the drawn size. */
  readonly old: string;
  /** The new file's cleaned text, with the root's size set to the drawn size. */
  readonly new: string;
  /** The size both sides are drawn at, in pixels (decision 8). */
  readonly size: Size;
  readonly oldMapping: SvgMapping;
  readonly newMapping: SvgMapping;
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
