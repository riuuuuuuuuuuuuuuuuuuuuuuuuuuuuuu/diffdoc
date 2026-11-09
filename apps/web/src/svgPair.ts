// The picture view of an SVG pair (Stage 6 Part K, decision 153): the page draws
// both sides and the worker compares the two drawings as pictures (SVG-3).
//
// The areas are a view onto the source changes and are never counted (SPEC 3.9);
// the plain-words line says what the picture shows, which may disagree with the
// source comparison. A side that cannot be drawn leaves the source cards alone.

import { MESSAGES, type AreaCard, type PictureDraw, type Raster } from '@diffdoc/engine';
import { comparer } from './comparer.ts';
import { drawSvg } from './svgDrawing.ts';

/** The picture view of an SVG pair: the areas the two drawings differ in, and the line that says what it shows. */
export interface SvgPictureView {
  readonly areas: readonly AreaCard[];
  readonly note: string;
}

/**
 * Draw both sides of an SVG pair and compare them as pictures. A side that cannot be
 * drawn says so, and the source cards stay as they are.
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
