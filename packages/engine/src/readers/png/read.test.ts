import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { zlibSync } from 'fflate';
import { readPng } from './read.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import type { Raster } from '../../model/file.ts';

// A 7 × 5 test picture: every pixel a different colour, some half transparent.
const W = 7, H = 5;
const original = Uint8Array.from({ length: W * H * 4 }, (_, i) => (i % 4 === 3 ? (i % 3 ? 255 : 128) : (i * 53 + 17) % 256));
const picture = () => sharp(Buffer.from(original), { raw: { width: W, height: H, channels: 4 } });

/** What sharp (libvips and libpng) decodes the same file to, as 8-bit RGBA. */
async function sharpPixels(file: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await sharp(file).ensureAlpha().raw({ depth: 'uchar' }).toBuffer());
}

const refusal = (run: () => unknown) => {
  try { run(); } catch (e) { if (e instanceof ReadRefusal) return e.refusal; throw e; }
  return undefined;
};
const bytes = (r: Raster) => new Uint8Array(r.data.buffer, r.data.byteOffset, r.data.length);

/** A PNG built by hand: IHDR fields, unfiltered rows (filter byte 0 added), and extra chunks before IDAT. */
function png(header: { width: number; height: number; depth: number; colourType: number; interlaced?: boolean }, rows: Uint8Array | undefined, extra: [string, Uint8Array][] = [], after: [string, Uint8Array][] = [], zlib?: Uint8Array) {
  const ihdr = new Uint8Array(13), view = new DataView(ihdr.buffer);
  view.setUint32(0, header.width);
  view.setUint32(4, header.height);
  ihdr.set([header.depth, header.colourType, 0, 0, header.interlaced ? 1 : 0], 8);
  const data = zlib ?? zlibSync(rows!);
  const chunks: [string, Uint8Array][] = [['IHDR', ihdr], ...extra, ['IDAT', data], ...after, ['IEND', new Uint8Array(0)]];
  const parts: Uint8Array[] = [Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])];
  for (const [type, body] of chunks) {
    const head = new Uint8Array(8);
    new DataView(head.buffer).setUint32(0, body.length);
    head.set(Array.from(type, (c) => c.charCodeAt(0)), 4);
    parts.push(head, body, new Uint8Array(4)); // CRC not checked
  }
  return Uint8Array.from(parts.flatMap((p) => Array.from(p)));
}

/** Rows with a filter byte (0, none) in front of each. */
const filtered = (rowBytes: number, raw: number[]) =>
  Uint8Array.from(Array.from({ length: raw.length / rowBytes }, (_, y) => [0, ...raw.slice(y * rowBytes, (y + 1) * rowBytes)]).flat());

test('8-bit RGBA, 16-bit RGB, gray and palette with transparency read as libpng reads them', async () => {
  const rgba = new Uint8Array(await picture().png().toBuffer());
  assert.deepEqual(bytes(readPng(rgba).pixels), original);

  // 16-bit RGB, rounded to 8-bit: (v × 255 + 32767) / 65535.
  const rgb16 = png({ width: 2, height: 1, depth: 16, colourType: 2 }, filtered(12, [0xff, 0xff, 0x80, 0x80, 0, 129, 0, 128, 0x12, 0x34, 0xab, 0xcd]));
  assert.deepEqual(Array.from(bytes(readPng(rgb16).pixels)), [255, 128, 1, 255, 0, 18, 171, 255]);

  for (const file of [
    await picture().flatten().toColourspace('b-w').png().toBuffer(), // gray
    await picture().png({ palette: true, colours: 6, dither: 0 }).toBuffer(), // palette with transparency
  ]) {
    const read = readPng(new Uint8Array(file));
    assert.equal(read.animated, false);
    assert.deepEqual(bytes(read.pixels), await sharpPixels(new Uint8Array(file)));
  }
});

test('interlaced 1, 2 and 4-bit pictures are put back together pass by pass', async () => {
  for (const [colours, bitdepth] of [[2, 1], [4, 2], [12, 4]] as const) {
    for (const progressive of [false, true]) {
      const options = { palette: true, colours, bitdepth, progressive, dither: 0 }; // sharp reads bitdepth; its types leave it out
      const file = new Uint8Array(await picture().png(options).toBuffer());
      assert.equal(file[28], progressive ? 1 : 0); // IHDR interlace byte
      assert.equal(file[24], bitdepth);
      assert.deepEqual(bytes(readPng(file).pixels), await sharpPixels(file), `${bitdepth}-bit, interlaced ${progressive}`);
    }
  }
});

test('a colour key makes gray and RGB pixels transparent', () => {
  const key16 = Uint8Array.from([0x12, 0x34]);
  const gray = readPng(png({ width: 2, height: 1, depth: 16, colourType: 0 }, filtered(4, [0x12, 0x34, 0x12, 0x35]), [['tRNS', key16]]));
  assert.deepEqual(Array.from(bytes(gray.pixels)), [18, 18, 18, 0, 18, 18, 18, 255]);
  const rgb = readPng(png({ width: 2, height: 1, depth: 8, colourType: 2 }, filtered(6, [1, 2, 3, 4, 5, 6]), [['tRNS', Uint8Array.from([0, 4, 0, 5, 0, 6])]]));
  assert.deepEqual(Array.from(bytes(rgb.pixels)), [1, 2, 3, 255, 4, 5, 6, 0]);
});

test('the orientation in eXIf and the colour profile in iCCP are applied', async () => {
  const exif = Uint8Array.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0, 0, 0]);
  const turned = readPng(png({ width: 3, height: 1, depth: 8, colourType: 0 }, filtered(3, [10, 20, 30]), [], [['eXIf', exif]]));
  assert.deepEqual([turned.pixels.width, turned.pixels.height], [1, 3]);
  assert.deepEqual(turned.size, { width: 1, height: 3 });
  assert.deepEqual([0, 1, 2].map((i) => turned.pixels.data[i * 4]), [10, 20, 30]); // the top row became the right-hand column

  // sRGB (200, 100, 50) stored with a Display P3 profile comes back as sRGB (200, 100, 50), give or take one level.
  const p3 = new Uint8Array(await sharp({ create: { width: 2, height: 2, channels: 3, background: { r: 200, g: 100, b: 50 } } }).withIccProfile('p3').png().toBuffer());
  const stored = await sharp(p3).raw().toBuffer({ resolveWithObject: false });
  assert.notDeepEqual(Array.from(stored.subarray(0, 3)), [200, 100, 50]);
  const [r, g, b] = readPng(p3).pixels.data;
  assert.ok(Math.abs(r! - 200) <= 1 && Math.abs(g! - 100) <= 1 && Math.abs(b! - 50) <= 1, `${r}, ${g}, ${b}`);
});

test('an animated PNG gives its first frame and says it is animated', () => {
  const header = { width: 2, height: 2, depth: 8, colourType: 0 };
  const actl = Uint8Array.from([0, 0, 0, 2, 0, 0, 0, 0]);
  const fctl = (seq: number, w: number, h: number, x: number, y: number) => {
    const b = new Uint8Array(26), v = new DataView(b.buffer);
    [seq, w, h, x, y].forEach((n, i) => v.setUint32(i * 4, n));
    return b;
  };
  const fdat = (seq: number, rows: Uint8Array) => {
    const z = zlibSync(rows), b = new Uint8Array(4 + z.length);
    new DataView(b.buffer).setUint32(0, seq);
    b.set(z, 4);
    return b;
  };
  const second = fdat(2, filtered(2, [99, 99, 99, 99]));

  // The file's own image is the first frame.
  const shown = readPng(png(header, filtered(2, [1, 2, 3, 4]), [['acTL', actl], ['fcTL', fctl(0, 2, 2, 0, 0)]], [['fcTL', fctl(1, 2, 2, 0, 0)], ['fdAT', second]]));
  assert.equal(shown.animated, true);
  assert.deepEqual([0, 1, 2, 3].map((i) => shown.pixels.data[i * 4]), [1, 2, 3, 4]);

  // The file's own image is not part of the animation: the first frame is a 1 × 1 frame at (1, 1).
  const hidden = readPng(png(header, filtered(2, [1, 2, 3, 4]), [['acTL', actl]], [['fcTL', fctl(0, 1, 1, 1, 1)], ['fdAT', fdat(1, filtered(1, [77]))], ['fcTL', fctl(2, 2, 2, 0, 0)], ['fdAT', second]]));
  assert.equal(hidden.animated, true);
  assert.deepEqual(Array.from(bytes(hidden.pixels)), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 77, 77, 77, 255]);

  assert.equal(readPng(png(header, filtered(2, [1, 2, 3, 4]))).animated, false);
});

test('a truncated file is damaged', async () => {
  const file = new Uint8Array(await picture().resize(200, 150, { kernel: 'nearest' }).png({ compressionLevel: 0 }).toBuffer());
  assert.equal(refusal(() => readPng(file.subarray(0, file.length >> 1))), MESSAGES.damaged);
  assert.equal(refusal(() => readPng(file.subarray(0, 30))), MESSAGES.damaged);
  assert.equal(refusal(() => readPng(png({ width: 2, height: 2, depth: 8, colourType: 0 }, filtered(2, [1, 2])))), MESSAGES.damaged); // one row short
});

test('a 1-bit 20000 × 20000 PNG is refused by the ceiling without decoding', () => {
  const rowBytes = 20_000 / 8;
  const zlib = zlibSync(new Uint8Array(20_000 * (1 + rowBytes)), { level: 9 });
  const file = png({ width: 20_000, height: 20_000, depth: 1, colourType: 0 }, undefined, [], [], zlib);
  assert.ok(file.length < 1_000_000);
  const start = performance.now();
  assert.equal(refusal(() => readPng(file)), MESSAGES.pictureTooLarge(400_000_000));
  assert.ok(performance.now() - start < 50, 'refused from the header, nothing unpacked');
});

test('image data that unpacks to more than the picture is cut to the picture', () => {
  // 2 × 1 gray, but the data unpacks to 100 MB.
  const big = new Uint8Array(100_000_000);
  big.set([0, 5, 6]);
  const read = readPng(png({ width: 2, height: 1, depth: 8, colourType: 0 }, undefined, [], [], zlibSync(big, { level: 9 })));
  assert.deepEqual(Array.from(bytes(read.pixels)), [5, 5, 5, 255, 6, 6, 6, 255]);
});
