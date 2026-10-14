// The small crops each area card shows (plan 3.11, IMG-4): the area's region
// plus CROP_PADDING_PX on every side, cut from a picture and shrunk with an
// area average to at most CROP_MAX_SIDE_PX on its longest side. Each crop is a
// copy with its own buffer, so it can be transferred to the page and the
// large pictures released (plan 3.5).

import type { Box, Raster } from '../../model/file.ts';
import { CROP_MAX_SIDE_PX, CROP_PADDING_PX } from './settings.ts';

export function crop(picture: Raster, region: Box): Raster {
  const x0 = Math.max(0, region.x - CROP_PADDING_PX), y0 = Math.max(0, region.y - CROP_PADDING_PX);
  const x1 = Math.min(picture.width, region.x + region.width + CROP_PADDING_PX);
  const y1 = Math.min(picture.height, region.y + region.height + CROP_PADDING_PX);
  const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
  const scale = Math.min(1, CROP_MAX_SIDE_PX / Math.max(w, h));
  const W = Math.max(1, Math.round(w * scale)), H = Math.max(1, Math.round(h * scale));
  const out = new Uint8ClampedArray(W * H * 4);
  const src = picture.data;
  for (let Y = 0; Y < H; Y++) {
    const top = y0 + Math.floor((Y * h) / H), bottom = Math.max(top + 1, y0 + Math.floor(((Y + 1) * h) / H));
    for (let X = 0; X < W; X++) {
      const left = x0 + Math.floor((X * w) / W), right = Math.max(left + 1, x0 + Math.floor(((X + 1) * w) / W));
      // Colour averaged weighted by alpha, so hidden colour under transparent pixels does not bleed in.
      let r = 0, g = 0, b = 0, a = 0, n = 0;
      for (let y = top; y < bottom; y++) {
        for (let x = left, i = (y * picture.width + left) * 4; x < right; x++, i += 4) {
          const alpha = src[i + 3]!;
          r += src[i]! * alpha; g += src[i + 1]! * alpha; b += src[i + 2]! * alpha; a += alpha; n++;
        }
      }
      const o = (Y * W + X) * 4;
      if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; }
      out[o + 3] = a / n;
    }
  }
  return { width: W, height: H, data: out };
}
