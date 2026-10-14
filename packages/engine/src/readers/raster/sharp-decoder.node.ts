// Node tests only: `sharp` (libjpeg-turbo, libwebp; a devDependency) stands
// in for the browser's decoder behind the same interface (SPEC Stage 5
// decision 89). Like the browser path it gives the stored values: no
// orientation (sharp turns a picture only when asked) and no colour
// conversion (`ignoreIcc`). The first frame only, as `pages` defaults to 1.
// Never imported by the engine itself, so it is not in the web build.

import sharp from 'sharp';
import type { PictureDecoder } from './browser.ts';
import { damaged } from '../refusal.ts';

export const sharpDecoder: PictureDecoder = async (bytes) => {
  try {
    const { data, info } = await sharp(bytes, { ignoreIcc: true, failOn: 'warning' }).ensureAlpha().raw({ depth: 'uchar' }).toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length) };
  } catch {
    throw damaged();
  }
};
