// The worker side of decoders.mjs, bundled for the browser by that script.
// It runs the engine's own picture code in a real browser worker: the browser
// decoder, the self-test, the JPEG and WebP readers, and the reduction.

import { decodeInBrowser, decoderIsFaithful, type PictureDecoder } from '../../packages/engine/src/readers/raster/browser.ts';
import { readJpg } from '../../packages/engine/src/readers/jpg/read.ts';
import { readWebp } from '../../packages/engine/src/readers/webp/read.ts';
import { readPng } from '../../packages/engine/src/readers/png/read.ts';
import { reduce, reducedSize } from '../../packages/engine/src/readers/raster/reduce.ts';
import { ReadRefusal } from '../../packages/engine/src/readers/refusal.ts';

/** `canvas`: hide ImageDecoder for this request, so the canvas path is used. */
type Request = { canvas?: boolean } & (
  | { op: 'selfTest' }
  | { op: 'read'; url: string; format: 'jpg' | 'webp' | 'png' }
  | { op: 'decode'; url: string; type: 'image/jpeg' | 'image/webp'; keep: boolean }
  | { op: 'reduce'; width: number; height: number });

const scope = self as unknown as { onmessage: (e: MessageEvent<Request>) => void; postMessage: (m: unknown) => void; ImageDecoder?: unknown };
const realImageDecoder = scope.ImageDecoder;

/** The browser decoder with one level added to the first pixel's red: what a privacy mode's noise does. */
const noisy: PictureDecoder = async (bytes, type) => {
  const raster = await decodeInBrowser(bytes, type);
  raster.data[0] = raster.data[0]! < 128 ? raster.data[0]! + 1 : raster.data[0]! - 1;
  return raster;
};

/** Pixels as base64: a few MB of text, where an array of numbers took seconds to send. */
function base64(data: Uint8ClampedArray): string {
  let out = '';
  for (let i = 0; i < data.length; i += 0x8000) out += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(out);
}

const fetchBytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());

async function handle(request: Request): Promise<unknown> {
  switch (request.op) {
    case 'selfTest':
      return { imageDecoder: typeof scope.ImageDecoder === 'function', faithful: await decoderIsFaithful(decodeInBrowser), noisy: await decoderIsFaithful(noisy) };
    case 'read': {
      const bytes = await fetchBytes(request.url);
      try {
        const read = await (request.format === 'jpg' ? readJpg(bytes) : request.format === 'png' ? readPng(bytes) : readWebp(bytes));
        return { size: read.size, animated: read.animated, data: base64(read.pixels.data) };
      } catch (error) {
        return { refusal: error instanceof ReadRefusal ? error.refusal : String(error) };
      }
    }
    case 'decode': {
      const bytes = await fetchBytes(request.url);
      const start = performance.now();
      const raster = await decodeInBrowser(bytes, request.type);
      const ms = performance.now() - start;
      return { width: raster.width, height: raster.height, ms, ...(request.keep ? { data: Array.from(raster.data) } : {}) };
    }
    case 'reduce': {
      const { width, height } = request;
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < data.length; i++) data[i] = (Math.imul(i, 2654435761) >>> 24) | (i % 4 === 3 ? 0xc0 : 0);
      const target = reducedSize({ width, height })!;
      const start = performance.now();
      reduce({ width, height, data }, target);
      return { ms: performance.now() - start };
    }
  }
}

scope.onmessage = (e) => {
  scope.ImageDecoder = e.data.canvas ? undefined : realImageDecoder;
  handle(e.data).then((result) => scope.postMessage(result), (error) => scope.postMessage({ error: String(error) }));
};
