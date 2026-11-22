// Is the area average right at a fractional ratio? (Stage 11 Part G2)
//
// The answer key's different-size pairs all use a whole-number ratio (0.5, 0.25, 4),
// and the area average has a fast path for those. The fractional ratios go through the
// other path. This script checks that path against a hand-computed answer: a step edge
// must come out as a box filter, and a flat picture must stay flat.
//
// Usage: node tools/browser-checks/area-average-check.mjs
import { framedCopy } from '../../packages/engine/src/compare/pictures/measure.ts';

const raster = (width, height, at) => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = at(x, y);
      const i = (y * width + x) * 4;
      data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
    }
  }
  return { width, height, data };
};

/** The frame for a new picture of `sw` pixels brought into a frame of `cw` pixels. */
const frameFor = (sw, cw) => ({ scale: cw / sw, covered: { x: 0, y: 0, width: cw, height: 1 } });

const row = (picture, count) => {
  const out = [];
  for (let x = 0; x < count; x++) out.push(picture.data[x * 4]);
  return out;
};

// 1. A step edge at a place that is not a multiple of the ratio: the box filter must
//    smear it over exactly one frame pixel.
{
  const sw = 12, cw = 8;
  const src = raster(sw, 1, (x) => (x < 5 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  const out = framedCopy(src, frameFor(sw, cw), cw, 1);
  console.log(`a step edge after 5 of 12 source pixels, brought into 8 frame pixels: ${row(out, cw).join(', ')}`);
  console.log('  the hand-computed box filter: 0,0,0,128,255,255,255,255 (the boundary pixel is half and half)');
}

// 2. A flat picture must stay flat, at a fractional ratio.
{
  const sw = 12, cw = 8;
  const src = raster(sw, 1, () => [200, 100, 50, 255]);
  const out = framedCopy(src, frameFor(sw, cw), cw, 1);
  console.log(`a flat picture: ${row(out, cw).join(', ')}`);
}

// 3. A single white pixel among black ones: its energy must be spread, not lost.
{
  const sw = 12, cw = 8;
  const src = raster(sw, 1, (x) => (x === 6 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
  const out = framedCopy(src, frameFor(sw, cw), cw, 1);
  const total = row(out, cw).reduce((a, b) => a + b, 0);
  console.log(`one white pixel among black ones: ${row(out, cw).join(', ')} (total ${total}; the source had 255)`);
}

// 4. The same down the rows: a step edge between two rows.
{
  const sh = 12, ch = 8;
  const src = raster(1, sh, (x, y) => (y < 5 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  const out = framedCopy(src, { scale: ch / sh, covered: { x: 0, y: 0, width: 1, height: ch } }, 1, ch);
  const column = [];
  for (let y = 0; y < ch; y++) column.push(out.data[y * 4]);
  console.log(`a step edge between two rows: ${column.join(', ')}`);
}

// 5. The energy of a whole picture: the sum of the frame pixels must be the sum of the
//    source pixels, when the frame covers all of it.
{
  const sw = 12, cw = 8;
  const src = raster(sw, 1, (x) => [x * 20, 0, 0, 255]);
  const out = framedCopy(src, frameFor(sw, cw), cw, 1);
  const source = Array.from({ length: sw }, (_, x) => x * 20).reduce((a, b) => a + b, 0);
  const frame = row(out, cw).reduce((a, b) => a + b, 0);
  console.log(`the energy: the source has ${source}, the frame has ${frame} (the frame is ${cw}/${sw} of the picture, so it should have ${source * cw / sw})`);
}
