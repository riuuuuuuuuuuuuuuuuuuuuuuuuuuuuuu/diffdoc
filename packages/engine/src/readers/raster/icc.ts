// Embedded colour profiles (SPEC Stage 5 decision 97). A profile made of three
// curves and a 3 × 3 matrix (sRGB, Display P3, Adobe RGB and the like) is
// used to convert the pixels to sRGB, the same way in every browser and in
// Node. Any other profile (lookup tables only, gray, CMYK) is ignored, and the
// stored values are compared as they are.

import type { Raster } from '../../model/file.ts';

type Curve = (x: number) => number;

/** The parts of a matrix-and-curve RGB profile: three curves to linear light, and the matrix to XYZ (D50). */
export interface MatrixProfile {
  readonly curves: readonly [Curve, Curve, Curve];
  /** Row-major 3 × 3: XYZ = matrix × linear RGB. */
  readonly matrix: readonly number[];
}

const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

/** Reads a matrix-and-curve RGB profile. Undefined for any other profile, or one that cannot be read. */
export function readMatrixProfile(icc: Uint8Array): MatrixProfile | undefined {
  if (icc.length < 132 || ascii(icc, 16, 4) !== 'RGB ' || ascii(icc, 20, 4) !== 'XYZ ') return undefined;
  const view = new DataView(icc.buffer, icc.byteOffset, icc.byteLength);
  const tags = new Map<string, { offset: number; size: number }>();
  const count = view.getUint32(128);
  for (let n = 0; n < count && 132 + n * 12 + 12 <= icc.length; n++) {
    const e = 132 + n * 12;
    const offset = view.getUint32(e + 4), size = view.getUint32(e + 8);
    if (offset + size <= icc.length) tags.set(ascii(icc, e, 4), { offset, size });
  }
  const s15 = (i: number) => view.getInt32(i) / 65536;
  const xyz = (name: string) => {
    const tag = tags.get(name);
    if (!tag || tag.size < 20 || ascii(icc, tag.offset, 4) !== 'XYZ ') return undefined;
    return [s15(tag.offset + 8), s15(tag.offset + 12), s15(tag.offset + 16)] as const;
  };
  const curve = (name: string): Curve | undefined => {
    const tag = tags.get(name);
    if (!tag || tag.size < 12) return undefined;
    const t = tag.offset;
    const type = ascii(icc, t, 4);
    if (type === 'curv') {
      const n = view.getUint32(t + 8);
      if (tag.size < 12 + 2 * n) return undefined;
      if (n === 0) return (x) => x;
      if (n === 1) {
        const gamma = view.getUint16(t + 12) / 256;
        return (x) => Math.pow(x, gamma);
      }
      const table = Array.from({ length: n }, (_, i) => view.getUint16(t + 12 + 2 * i) / 65535);
      return (x) => {
        const p = x * (n - 1), i = Math.min(n - 2, Math.floor(p)), f = p - i;
        return table[i]! * (1 - f) + table[i + 1]! * f;
      };
    }
    if (type === 'para') {
      const fn = view.getUint16(t + 8);
      const needed = [1, 3, 4, 5, 7][fn];
      if (needed === undefined || tag.size < 12 + 4 * needed) return undefined;
      const [g, a = 1, b = 0, c = 0, d = 0, e = 0, f = 0] = Array.from({ length: needed }, (_, i) => s15(t + 12 + 4 * i));
      const pow = (v: number) => (v > 0 ? Math.pow(v, g!) : 0);
      switch (fn) {
        case 0: return (x) => pow(x);
        case 1: return (x) => (x >= -b / a ? pow(a * x + b) : 0);
        case 2: return (x) => (x >= -b / a ? pow(a * x + b) + c : c);
        case 3: return (x) => (x >= d ? pow(a * x + b) : c * x);
        default: return (x) => (x >= d ? pow(a * x + b) + e : c * x + f);
      }
    }
    return undefined;
  };
  const r = xyz('rXYZ'), g = xyz('gXYZ'), b = xyz('bXYZ');
  const rc = curve('rTRC'), gc = curve('gTRC'), bc = curve('bTRC');
  if (!r || !g || !b || !rc || !gc || !bc) return undefined;
  return { curves: [rc, gc, bc], matrix: [r[0], g[0], b[0], r[1], g[1], b[1], r[2], g[2], b[2]] };
}

/** sRGB's colorants adapted to D50, as an ICC profile stores them (Bradford). Row-major, XYZ = M × linear sRGB. */
const SRGB_TO_XYZ = [
  0.4360747, 0.3850649, 0.1430804,
  0.2225045, 0.7168786, 0.0606169,
  0.0139322, 0.0971045, 0.7141733,
];

const srgbToLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const linearToSrgb = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

function invert3(m: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map((v) => v / det);
}

function multiply3(m: readonly number[], n: readonly number[]): number[] {
  const out: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out.push(m[r * 3]! * n[c]! + m[r * 3 + 1]! * n[3 + c]! + m[r * 3 + 2]! * n[6 + c]!);
  return out;
}

const OUT_STEPS = 65535;
let encodeTable: Uint8Array | undefined;

/** Linear sRGB 0..1, in 65,536 steps, to 8-bit sRGB. */
function srgbEncodeTable(): Uint8Array {
  if (!encodeTable) {
    encodeTable = new Uint8Array(OUT_STEPS + 1);
    for (let i = 0; i <= OUT_STEPS; i++) encodeTable[i] = Math.round(linearToSrgb(i / OUT_STEPS) * 255);
  }
  return encodeTable;
}

/**
 * True when converting would change no pixel by more than about half a level:
 * the profile is sRGB (or close enough), so the pixels are left exactly as
 * stored and an sRGB file compares equal to the same file with no profile.
 */
function isSrgb(profile: MatrixProfile, toSrgb: readonly number[]): boolean {
  const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (toSrgb.some((v, i) => Math.abs(v - identity[i]!) > 0.002)) return false;
  for (let v = 0; v < 256; v++) {
    const x = v / 255, want = srgbToLinear(x);
    if (profile.curves.some((curve) => Math.abs(linearToSrgb(Math.min(1, Math.max(0, curve(x)))) - linearToSrgb(want)) > 0.5 / 255)) return false;
  }
  return true;
}

/** Converts the pixels to sRGB in place, when the profile is a matrix-and-curve RGB profile that is not sRGB. Alpha is kept. */
export function convertToSrgb(raster: Raster, icc: Uint8Array | undefined): void {
  const profile = icc && readMatrixProfile(icc);
  if (!profile) return;
  const m = multiply3(invert3(SRGB_TO_XYZ), profile.matrix);
  if (isSrgb(profile, m)) return;
  const lin = profile.curves.map((curve) => Float32Array.from({ length: 256 }, (_, v) => curve(v / 255)));
  const [lr, lg, lb] = lin as [Float32Array, Float32Array, Float32Array];
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = m as [number, number, number, number, number, number, number, number, number];
  const enc = srgbEncodeTable();
  // The pixels are written through a plain byte view: the table holds values from 0 to 255, so
  // nothing is clamped and the bytes are the same as the clamped ones.
  const data = new Uint8Array(raster.data.buffer, raster.data.byteOffset, raster.data.length);
  for (let i = 0; i < data.length; i += 4) {
    const r = lr[data[i]!]!, g = lg[data[i + 1]!]!, b = lb[data[i + 2]!]!;
    const vr = m0 * r + m1 * g + m2 * b, vg = m3 * r + m4 * g + m5 * b, vb = m6 * r + m7 * g + m8 * b;
    data[i] = enc[vr <= 0 ? 0 : vr >= 1 ? OUT_STEPS : Math.round(vr * OUT_STEPS)]!;
    data[i + 1] = enc[vg <= 0 ? 0 : vg >= 1 ? OUT_STEPS : Math.round(vg * OUT_STEPS)]!;
    data[i + 2] = enc[vb <= 0 ? 0 : vb >= 1 ? OUT_STEPS : Math.round(vb * OUT_STEPS)]!;
  }
}
