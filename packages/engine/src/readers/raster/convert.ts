// Decoded samples to 8-bit RGBA, the one pixel layout the comparison uses
// (SPEC Stage 5 decision 97): 16-bit rounded to 8-bit, grayscale copied into
// red, green and blue, a palette expanded with its transparency, a colour key
// made transparent.

import type { Raster } from '../../model/file.ts';

export type BitDepth = 1 | 2 | 4 | 8 | 16;

/** Samples as a decoder gives them, before conversion. */
export interface Samples {
  readonly width: number;
  readonly height: number;
  /**
   * One sample per element for depths 8 and 16. For depths 1, 2 and 4, packed
   * bits, most significant first, each row starting on a new byte (as in PNG).
   */
  readonly data: Uint8Array | Uint8ClampedArray | Uint16Array;
  readonly depth: BitDepth;
  /** 1 gray (or palette index), 2 gray and alpha, 3 RGB, 4 RGBA. */
  readonly channels: 1 | 2 | 3 | 4;
  /** Palette entries [r, g, b] or [r, g, b, a], 8-bit. When set, the single channel is an index. */
  readonly palette?: readonly (readonly number[])[];
  /** A colour key (PNG tRNS for gray or RGB), in the samples' own units: pixels equal to it are transparent. */
  readonly key?: readonly number[];
}

/** A 16-bit value as 8-bit, rounded: (v × 255 + 32767) / 65535, rounded down. */
export const to8bit = (v: number) => Math.floor((v * 255 + 32767) / 65535);

let table16: Uint8Array | undefined;
function to8bitTable(): Uint8Array {
  if (!table16) {
    table16 = new Uint8Array(65536);
    for (let v = 0; v < 65536; v++) table16[v] = to8bit(v);
  }
  return table16;
}

/** Sample n of a row of packed samples. */
function packedSample(data: Samples['data'], rowStart: number, x: number, depth: number): number {
  const bit = x * depth;
  const byte = data[rowStart + (bit >> 3)]!;
  return (byte >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
}

export function samplesToRgba(s: Samples): Raster {
  const { width, height, data, depth, channels, palette, key } = s;
  const out = new Uint8ClampedArray(width * height * 4);
  if (depth < 8) {
    // Gray or palette index, packed. Gray scales to 0..255: 1-bit by 255, 2-bit by 85, 4-bit by 17.
    const rowBytes = Math.ceil((width * depth) / 8);
    const scale = 255 / ((1 << depth) - 1);
    for (let y = 0, o = 0; y < height; y++) {
      for (let x = 0; x < width; x++, o += 4) {
        const v = packedSample(data, y * rowBytes, x, depth);
        if (palette) setPalette(out, o, palette, v);
        else {
          out[o] = out[o + 1] = out[o + 2] = v * scale;
          out[o + 3] = key && v === key[0] ? 0 : 255;
        }
      }
    }
    return { width, height, data: out };
  }
  const t = depth === 16 ? to8bitTable() : undefined;
  const at = (i: number) => (t ? t[data[i]!]! : data[i]!);
  const n = width * height;
  for (let p = 0, i = 0, o = 0; p < n; p++, i += channels, o += 4) {
    switch (channels) {
      case 1:
        if (palette) { setPalette(out, o, palette, data[i]!); break; }
        out[o] = out[o + 1] = out[o + 2] = at(i);
        out[o + 3] = key && data[i] === key[0] ? 0 : 255;
        break;
      case 2:
        out[o] = out[o + 1] = out[o + 2] = at(i);
        out[o + 3] = at(i + 1);
        break;
      case 3:
        out[o] = at(i); out[o + 1] = at(i + 1); out[o + 2] = at(i + 2);
        out[o + 3] = key && data[i] === key[0] && data[i + 1] === key[1] && data[i + 2] === key[2] ? 0 : 255;
        break;
      case 4:
        out[o] = at(i); out[o + 1] = at(i + 1); out[o + 2] = at(i + 2); out[o + 3] = at(i + 3);
        break;
    }
  }
  return { width, height, data: out };
}

/** An index past the end of the palette is opaque black. */
function setPalette(out: Uint8ClampedArray, o: number, palette: NonNullable<Samples['palette']>, index: number) {
  const entry = palette[index];
  out[o] = entry?.[0] ?? 0;
  out[o + 1] = entry?.[1] ?? 0;
  out[o + 2] = entry?.[2] ?? 0;
  out[o + 3] = entry?.[3] ?? 255;
}
