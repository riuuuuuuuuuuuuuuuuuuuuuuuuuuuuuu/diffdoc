// The picture view of an SVG pair (Stage 6 Part K, decision 153): the page draws
// both sides and the worker compares the two drawings as pictures (SVG-3).
//
// The areas are a view onto the source changes and are never counted (SPEC 3.9);
// the plain-words line says what the picture shows, which may disagree with the
// source comparison. A side that cannot be drawn leaves the source cards alone.

import { MESSAGES, type AreaCard, type ComparisonResult, type PictureDraw, type Raster } from '@diffdoc/engine';
import { comparer } from './comparer.ts';
import { drawSvg } from './svgDrawing.ts';

/** The picture view of an SVG pair: the areas the two drawings differ in, and the line that says what it shows. */
export interface SvgPictureView {
  readonly areas: readonly AreaCard[];
  readonly note: string;
}

/** The two drawings and what the picture engine found in them. */
export interface SvgDrawnPair {
  readonly old: Raster;
  readonly new: Raster;
  readonly areas: readonly AreaCard[];
  readonly note: string;
}

/**
 * Draw both sides of an SVG pair and compare them as pictures. A side that cannot be
 * drawn says so, and the source cards stay as they are.
 */
export async function drawSvgPair(draw: PictureDraw): Promise<SvgDrawnPair | { readonly failed: string }> {
  let oldPicture: Raster;
  let newPicture: Raster;
  try {
    [oldPicture, newPicture] = await Promise.all([drawSvg(draw.old, draw.size), drawSvg(draw.new, draw.size)]);
  } catch {
    return { failed: MESSAGES.svgNotDrawn };
  }
  const outcome = await comparer.compareSvgPictures(oldPicture, newPicture);
  if (outcome.kind !== 'areas') return { failed: MESSAGES.svgNotDrawn };
  return { old: oldPicture, new: newPicture, areas: outcome.areas, note: outcome.note };
}

/**
 * The source result with the picture view on it: the areas the two drawings differ in, or the
 * message that the picture could not be drawn. The source changes are never touched: they are
 * the count, and the picture is only a view onto them (SPEC 3.9). A result with no drawing
 * (identical files, or a format that is not an SVG) comes back as it was.
 */
export async function svgResultWithPicture(result: ComparisonResult): Promise<ComparisonResult> {
  if (!result.pictureDraw) return result;
  const picture = await drawSvgPair(result.pictureDraw);
  return {
    ...result,
    pictureView: 'areas' in picture
      ? { areas: picture.areas, note: picture.note }
      : { areas: [], failed: picture.failed },
  };
}
