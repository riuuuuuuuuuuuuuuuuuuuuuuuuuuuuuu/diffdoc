// The picture pair with all three kinds of change (Stage 11 Part F, SPEC decision 201): one area
// added, one removed and one changed. The answer key has no pair with all three (img-34 has two),
// so this pair is made here: a plain background with a textured patch in it, and the same picture
// with a shape added on the plain ground, a patch painted flat (removed) and a patch recoloured
// (changed).
//
// The pair is written to tools/browser-checks/pairs/box-kinds/ (that folder is not in the
// repository: it is made on demand, as the PDF pairs are).
//
// Usage: node tools/browser-checks/make-box-pair.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(here, 'pairs/box-kinds');
mkdirSync(out, { recursive: true });

const W = 800, H = 600;
/** The textured patch: the same place in both pictures, and a second one that only the old one has. */
const PATCHES = [{ x: 80, y: 80, w: 200, h: 200 }, { x: 420, y: 80, w: 200, h: 200 }];
/** The shape that only the new picture has, on the plain ground. */
const SHAPE = { x: 80, y: 380, w: 120, h: 120 };
const GROUND = [232, 232, 232];
const FLAT = GROUND; // the ground's own colour: the patch has nothing in it any more
const SHAPE_COLOUR = [200, 40, 40];

/** The same noise in the same places in both pictures: a fixed seed, so the pair is the same every time. */
const noise = (x, y) => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

const picture = (changed) => {
  const pixels = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const at = (y * W + x) * 3;
      let [r, g, b] = GROUND;
      const patch = PATCHES.find((p) => x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h);
      if (patch) {
        const n = noise(x, y);
        r = 60 + n * 140; g = 60 + n * 140; b = 60 + n * 140;
        if (changed) {
          // The second patch is painted with the ground's colour: it had content and now has none (Area removed).
          if (patch === PATCHES[1]) { r = FLAT[0]; g = FLAT[1]; b = FLAT[2]; }
          // The first patch is recoloured: it still has content, and it is different (Area changed).
          else { r = Math.min(255, r + 70); g = Math.max(0, g - 50); b = Math.max(0, b - 50); }
        }
      }
      if (changed && x >= SHAPE.x && x < SHAPE.x + SHAPE.w && y >= SHAPE.y && y < SHAPE.y + SHAPE.h) {
        r = SHAPE_COLOUR[0]; g = SHAPE_COLOUR[1]; b = SHAPE_COLOUR[2];
      }
      pixels[at] = r; pixels[at + 1] = g; pixels[at + 2] = b;
    }
  }
  return pixels;
};

const png = (pixels) => sharp(pixels, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer();

writeFileSync(join(out, 'old.png'), await png(picture(false)));
writeFileSync(join(out, 'new.png'), await png(picture(true)));
console.log(`The pair with all three kinds of change is in ${out} (old.png and new.png).`);
