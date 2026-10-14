// JPEG and WebP are decoded by the browser (SPEC Stage 5 decision 89).
//
// - `ImageDecoder` (WebCodecs) where the browser has it and it gives an RGB
//   frame: the first frame is copied out as RGBA with no canvas at all.
// - Otherwise `createImageBitmap`, with the pixels read back from a canvas a
//   strip of rows at a time, so no canvas is ever larger than 4 megapixels.
// - The browser is asked for the values as stored: no colour conversion and
//   no premultiplied alpha. It is not trusted to leave the orientation tag
//   alone (Chromium applies it to a JPEG even when asked not to), so the
//   readers hand it a copy with the tag set to upright (`clearOrientation`),
//   then apply the orientation and the colour profile themselves.
// - Whatever the browser refuses or fails on is a damaged file; it never
//   crashes the comparison.
// - Before the first decode in a worker, a self-test decodes two tiny pictures
//   with known pixels through the same path. If they come back altered (some
//   privacy modes add noise to picture data), every JPEG and WebP comparison
//   in that worker stops with the section 8 message.
//
// In Node tests `useDecoder` swaps in a stand-in (`sharp-decoder.node.ts`)
// behind the same interface.

import type { Raster } from '../../model/file.ts';
import { MESSAGES } from '../../model/messages.ts';
import { ReadRefusal, damaged } from '../refusal.ts';

export type BrowserPictureType = 'image/jpeg' | 'image/webp';

/** Bytes and type in, 8-bit RGBA as stored out. Throws the damaged refusal when the picture cannot be decoded. */
export type PictureDecoder = (bytes: Uint8Array, type: BrowserPictureType) => Promise<Raster>;

/** The largest canvas the readback uses, in pixels. */
const STRIP_PIXELS = 4_000_000;

/** The browser's decoder: `ImageDecoder` first, else `createImageBitmap` and canvas strips. */
export const decodeInBrowser: PictureDecoder = async (bytes, type) => {
  try {
    if (typeof ImageDecoder === 'function') {
      const raster = await viaImageDecoder(bytes, type);
      if (raster) return raster;
    }
    return await viaCanvas(bytes, type);
  } catch {
    throw damaged();
  }
};

/**
 * The first frame from WebCodecs, or undefined when it is not an RGB frame.
 * Chromium gives a JPEG with subsampled colour and a lossy WebP as YUV
 * frames, and its own conversion of those to RGB differs from the image
 * decoders' by up to 71 levels on fine colour detail (measured in Chromium
 * 151 with tools/browser-checks/decoders.mjs), so those go the canvas way,
 * which gives what libjpeg-turbo and libwebp give.
 */
async function viaImageDecoder(bytes: Uint8Array, type: BrowserPictureType): Promise<Raster | undefined> {
  if (!(await ImageDecoder.isTypeSupported(type))) return undefined;
  const decoder = new ImageDecoder({ data: bytes, type, colorSpaceConversion: 'none', preferAnimation: false });
  try {
    const { image } = await decoder.decode({ frameIndex: 0 });
    try {
      const format = image.format;
      if (format !== 'RGBA' && format !== 'RGBX' && format !== 'BGRA' && format !== 'BGRX') return undefined;
      const { width, height } = image.visibleRect ?? { width: image.displayWidth, height: image.displayHeight };
      const data = new Uint8ClampedArray(width * height * 4);
      await image.copyTo(data, { layout: [{ offset: 0, stride: width * 4 }] });
      const bgr = format === 'BGRA' || format === 'BGRX', opaque = format === 'RGBX' || format === 'BGRX';
      if (bgr || opaque) {
        for (let i = 0; i < data.length; i += 4) {
          if (bgr) { const b = data[i]!; data[i] = data[i + 2]!; data[i + 2] = b; }
          if (opaque) data[i + 3] = 255;
        }
      }
      return { width, height, data };
    } finally {
      image.close();
    }
  } finally {
    decoder.close();
  }
}

/** `createImageBitmap`, then the pixels read back through a canvas of at most STRIP_PIXELS. */
async function viaCanvas(bytes: Uint8Array, type: BrowserPictureType): Promise<Raster> {
  const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  try {
    const { width, height } = bitmap;
    const rows = Math.max(1, Math.min(height, Math.floor(STRIP_PIXELS / width)));
    const canvas = new OffscreenCanvas(width, rows);
    const context = canvas.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' });
    if (!context) throw damaged();
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y += rows) {
      const strip = Math.min(rows, height - y);
      context.clearRect(0, 0, width, rows);
      context.drawImage(bitmap, 0, y, width, strip, 0, 0, width, strip);
      data.set(context.getImageData(0, 0, width, strip, { colorSpace: 'srgb' }).data, y * width * 4);
    }
    return { width, height, data };
  } finally {
    bitmap.close();
  }
}

// The self-test pictures, made with libvips. The WebP is lossless, 4 × 4,
// fully opaque, and must come back exactly. The JPEG is 16 × 8, quality 100,
// no chroma subsampling: two flat 8 × 8 blocks, which every decoder gives
// within 2 levels of the colours below.
const TEST_WEBP = 'UklGRlAAAABXRUJQVlA4TEQAAAAvA8AAAH+gpm0Dhj/UQOj6CkIgkIZoclhksWByDSl/oCTmn2yAojA6ZF3gcITb+xNAJAARbbHFFltssMUWnyL6Hzsopw==';
const TEST_WEBP_RGB = [
  7, 200, 90, 68, 57, 119, 129, 170, 148, 190, 27, 177, 251, 140, 206, 56, 253, 235, 117, 110, 8, 178, 223, 37,
  239, 80, 66, 44, 193, 95, 105, 50, 124, 166, 163, 153, 227, 20, 182, 32, 133, 211, 93, 246, 240, 154, 103, 13,
];
const TEST_JPEG = '/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAAIABADAREAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAABgj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAACgn/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCH07yQCAxgBd//2Q==';
/** The left and right block colours of the test JPEG. */
const TEST_JPEG_BLOCKS = [[200, 60, 40], [30, 120, 220]] as const;
/** Levels per channel a JPEG decoder may differ by. */
export const JPEG_TOLERANCE = 2;

const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/**
 * True when `decode` gives the self-test pictures back as they are stored.
 * Tests and the browser check pass a decoder that adds noise, to see it fail.
 */
export async function decoderIsFaithful(decode: PictureDecoder): Promise<boolean> {
  try {
    const webp = await decode(fromBase64(TEST_WEBP), 'image/webp');
    if (webp.width !== 4 || webp.height !== 4) return false;
    for (let p = 0; p < 16; p++) {
      for (let c = 0; c < 3; c++) if (webp.data[p * 4 + c] !== TEST_WEBP_RGB[p * 3 + c]) return false;
      if (webp.data[p * 4 + 3] !== 255) return false;
    }
    const jpeg = await decode(fromBase64(TEST_JPEG), 'image/jpeg');
    if (jpeg.width !== 16 || jpeg.height !== 8) return false;
    for (let p = 0; p < 128; p++) {
      const block = TEST_JPEG_BLOCKS[(p % 16) >> 3]!;
      for (let c = 0; c < 3; c++) if (Math.abs(jpeg.data[p * 4 + c]! - block[c]!) > JPEG_TOLERANCE) return false;
      if (jpeg.data[p * 4 + 3] !== 255) return false;
    }
    return true;
  } catch {
    return false;
  }
}

let decoder: PictureDecoder = decodeInBrowser;
let selfTest: Promise<boolean> | undefined;

/** Replaces the decoder, for Node tests. The self-test runs again for the new one. */
export function useDecoder(next: PictureDecoder): void {
  decoder = next;
  selfTest = undefined;
}

/**
 * What the JPEG and WebP readers call: the self-test once per worker, then
 * the decoder. Throws the "browser changes picture data" refusal when the
 * self-test failed, and the damaged refusal when this picture cannot be decoded.
 */
export async function decodeStored(bytes: Uint8Array, type: BrowserPictureType): Promise<Raster> {
  selfTest ??= decoderIsFaithful(decoder);
  if (!(await selfTest)) throw new ReadRefusal(MESSAGES.browserAltersPictures);
  try {
    return await decoder(bytes, type);
  } catch (error) {
    throw error instanceof ReadRefusal ? error : damaged();
  }
}
