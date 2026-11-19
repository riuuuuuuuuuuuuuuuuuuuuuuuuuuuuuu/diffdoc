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
  const n = width * height;
  const out = new Uint8ClampedArray(n * 4);
  // The pixels are written through a plain byte view: every value written is a level from 0 to 255,
  // so nothing is clamped and the bytes are the same as the clamped ones.
  const bytes = new Uint8Array(out.buffer);
  const colours = palette && paletteTable(palette);
  if (depth < 8) {
    // Gray or palette index, packed. Gray scales to 0..255: 1-bit by 255, 2-bit by 85, 4-bit by 17.
    const rowBytes = Math.ceil((width * depth) / 8);
    const scale = 255 / ((1 << depth) - 1);
    for (let y = 0, o = 0; y < height; y++) {
      for (let x = 0; x < width; x++, o += 4) {
        const v = packedSample(data, y * rowBytes, x, depth);
        if (colours) out.set(colours.subarray(v * 4, v * 4 + 4), o);
        else {
          out[o] = out[o + 1] = out[o + 2] = v * scale;
          out[o + 3] = key && v === key[0] ? 0 : 255;
        }
      }
    }
    return { width, height, data: out };
  }
  // 16-bit samples first become 8-bit, so each layout has one plain loop.
  const v = depth === 16 ? narrow(data) : data;
  if (colours) {
    for (let p = 0, o = 0; p < n; p++, o += 4) {
      const e = v[p]! * 4;
      out[o] = colours[e]!; out[o + 1] = colours[e + 1]!; out[o + 2] = colours[e + 2]!; out[o + 3] = colours[e + 3]!;
    }
  } else if (channels === 4) {
    out.set(v);
  } else if (channels === 3) {
    for (let p = 0, i = 0, o = 0; p < n; p++, i += 3, o += 4) {
      bytes[o] = v[i]!; bytes[o + 1] = v[i + 1]!; bytes[o + 2] = v[i + 2]!; bytes[o + 3] = 255;
    }
  } else {
    for (let p = 0, i = 0, o = 0; p < n; p++, i += channels, o += 4) {
      bytes[o] = bytes[o + 1] = bytes[o + 2] = v[i]!;
      bytes[o + 3] = channels === 2 ? v[i + 1]! : 255;
    }
  }
  if (key && !palette) {
    // Compared on the stored samples, before any rounding to 8 bits.
    for (let p = 0, i = 0; p < n; p++, i += channels) {
      if (data[i] === key[0] && (channels === 1 || (data[i + 1] === key[1] && data[i + 2] === key[2]))) out[p * 4 + 3] = 0;
    }
  }
  return { width, height, data: out };
}

function narrow(data: Samples['data']): Uint8Array {
  const table = to8bitTable();
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) out[i] = table[data[i]!]!;
  return out;
}

/** The palette as 256 RGBA entries. An index past the end of the palette is opaque black. */
function paletteTable(palette: NonNullable<Samples['palette']>): Uint8Array {
  const table = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const entry = palette[i];
    table.set([entry?.[0] ?? 0, entry?.[1] ?? 0, entry?.[2] ?? 0, entry?.[3] ?? 255], i * 4);
  }
  return table;
}
