// The browser side of the SVG drawing check (Stage 6 Part K1, SPEC decision 153):
// the page draws a pair of cleaned SVGs and the picture engine compares the two
// drawings. The drawing is the page's own module (apps/web/src/svgDrawing.ts), so
// the check measures what the site will do.

import { drawSvg } from '../../apps/web/src/svgDrawing.ts';
import { compareSvgDrawings } from '../../packages/engine/src/compare/svgPictures.ts';
import { formatLocation } from '../../packages/engine/src/model/location.ts';
import type { PictureDraw } from '../../packages/engine/src/model/picture.ts';

export interface AreaSummary {
  readonly label: string;
  readonly location: string;
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** Draw a pair of cleaned SVGs and compare the two drawings, in the browser. */
export async function drawPair(draw: PictureDraw): Promise<{ readonly areas: readonly AreaSummary[]; readonly note: string }> {
  const [oldPicture, newPicture] = await Promise.all([drawSvg(draw.old, draw.size), drawSvg(draw.new, draw.size)]);
  const compared = compareSvgDrawings(oldPicture, newPicture, { old: draw.oldMapping, new: draw.newMapping });
  return {
    areas: compared.areas.map((area) => ({
      label: area.label,
      location: formatLocation(area.location),
      box: area.detail.box,
    })),
    note: compared.note,
  };
}

(window as unknown as { svgCheck: { drawPair: typeof drawPair } }).svgCheck = { drawPair };
