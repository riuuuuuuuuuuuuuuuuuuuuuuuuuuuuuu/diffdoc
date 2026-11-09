// The SVG drawing on the page (SPEC Stage 6 decision 137): the cleaned text of an SVG
// file becomes a blob URL, an <img> draws it, and a canvas reads the pixels back.
//
// The page does this, not the comparison worker: an <img> needs the DOM, which a worker
// does not have. The text is the cleaned text, never the user's file, so no script runs
// and nothing is fetched (the security policy allows blob: images).
//
// White is behind the transparent parts, so two drawings are compared the same way the
// picture engine compares two pictures.

import { MESSAGES, type AreaCard, type PictureDraw, type Raster, type Size } from '@diffdoc/engine';
import { comparer } from './comparer.ts';

/** How long one side may take to draw before the drawing is given up (decision 153). */
export const SVG_DRAW_TIMEOUT_MS = 10_000;

/** The drawing failed: the image did not load, or it took too long. */
export class SvgDrawError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SvgDrawError';
  }
}

/** Load an image from a URL, or give up after the time limit. */
function loadImage(url: string, timeoutMs: number): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => reject(new SvgDrawError('the drawing took too long')), timeoutMs);
    image.onload = () => { clearTimeout(timer); resolve(image); };
    image.onerror = () => { clearTimeout(timer); reject(new SvgDrawError('the picture could not be drawn')); };
    image.src = url;
  });
}

/** Draw the cleaned text of an SVG at the given size. The pixels are RGBA, white behind the transparent parts. */
export async function drawSvg(text: string, size: Size, timeoutMs: number = SVG_DRAW_TIMEOUT_MS): Promise<Raster> {
  const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    const image = await loadImage(url, timeoutMs);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext('2d');
    if (context === null) throw new SvgDrawError('the picture could not be drawn');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(image, 0, 0, size.width, size.height);
    return { width: size.width, height: size.height, data: context.getImageData(0, 0, size.width, size.height).data };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The picture view of an SVG pair: the areas the two drawings differ in, and the line that says what it shows. */
export interface SvgPictureView {
  readonly areas: readonly AreaCard[];
  readonly note: string;
}

/**
 * Draw both sides of an SVG pair and compare them as pictures (SVG-3, decision 153). The areas
 * are a view onto the source changes and are never counted (SPEC 3.9). A side that cannot be
 * drawn leaves the source cards alone and says so.
 */
export async function drawSvgPair(draw: PictureDraw): Promise<SvgPictureView | { readonly failed: string }> {
  let oldPicture: Raster;
  let newPicture: Raster;
  try {
    [oldPicture, newPicture] = await Promise.all([drawSvg(draw.old, draw.size), drawSvg(draw.new, draw.size)]);
  } catch {
    return { failed: MESSAGES.svgNotDrawn };
  }
  const outcome = await comparer.compareSvgPictures(oldPicture, newPicture);
  if (outcome.kind !== 'areas') return { failed: MESSAGES.svgNotDrawn };
  return { areas: outcome.areas, note: outcome.note };
}
