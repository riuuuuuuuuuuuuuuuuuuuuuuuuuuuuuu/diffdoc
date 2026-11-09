// Node only: sharp (librsvg) draws the cleaned SVG text, the way the page's <img>
// draws it in the browser (SPEC Stage 6 decision 137). The answer key runs in Node,
// where there is no <img>, so this is how the picture areas of the SVG pairs are
// scored (decision 153).
//
// The drawing text is the cleaned text of the file with the root's size set, so the
// drawing is at the size decision 8 sets. White is behind the transparent parts.

import sharp from 'sharp';
import type { Raster, Size } from '../../model/file.ts';

/** Draw a cleaned SVG at the given size. The pixels are RGBA, white behind the transparent parts. */
export async function drawSvgNode(text: string, size: Size): Promise<Raster> {
  const { data, info } = await sharp(Buffer.from(text), { density: 72 })
    .flatten({ background: '#ffffff' })
    .ensureAlpha()
    .raw({ depth: 'uchar' })
    .toBuffer({ resolveWithObject: true });
  return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
}
