// The pure parts of the Difference view (Stage 5 Part F2, VIEW-10).
import { describe, expect, it } from 'vitest';
import { DIFFERENCE_MAX_PIXELS, differenceImage, differenceMap, differenceSize, maskUncovered } from './pictureDifference.ts';

const grey = (w: number, h: number, v: number, a = 255) => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let p = 0; p < w * h; p++) data.set([v, v, v, a], p * 4);
  return data;
};
const set = (data: Uint8ClampedArray, index: number, rgba: number[]) => data.set(rgba, index * 4);

describe('differenceMap', () => {
  it('an identical pair is all zero', () => {
    const a = grey(6, 5, 123);
    expect([...differenceMap(a, grey(6, 5, 123))].every((v) => v === 0)).toBe(true);
    const picture = new Uint8ClampedArray(6 * 5 * 4).map((_, i) => (i * 37) % 256);
    expect([...differenceMap(picture, new Uint8ClampedArray(picture))].every((v) => v === 0)).toBe(true);
  });

  it('a known one-pixel change is exactly that pixel', () => {
    const a = grey(4, 4, 100), b = grey(4, 4, 100);
    set(b, 1 * 4 + 2, [200, 200, 200, 255]); // row 1, column 2
    const map = differenceMap(a, b);
    // A grey step of 100 levels is 100 / 255 of the way from black to white (SPEC decision 100): byte 100.
    expect(map[1 * 4 + 2]).toBe(100);
    expect([...map].filter((v) => v !== 0)).toHaveLength(1);
  });

  it('black against white is the top byte, and a bigger change is a bigger byte', () => {
    const a = grey(3, 1, 0), b = grey(3, 1, 0);
    set(b, 0, [255, 255, 255, 255]); set(b, 1, [50, 50, 50, 255]); set(b, 2, [150, 150, 150, 255]);
    const map = differenceMap(a, b);
    expect(map[0]).toBe(255);
    expect(map[1]!).toBeLessThan(map[2]!);
    expect(map[2]!).toBeLessThan(map[0]!);
  });

  it('fully transparent pixels are equal whatever colour they hide; transparent against opaque differs (decision 97)', () => {
    const a = grey(2, 1, 0, 0), b = grey(2, 1, 0, 0);
    set(b, 0, [255, 0, 0, 0]);
    set(a, 1, [10, 10, 10, 255]); set(b, 1, [10, 10, 10, 0]);
    const map = differenceMap(a, b);
    expect(map[0]).toBe(0);
    expect(map[1]!).toBeGreaterThan(0);
  });
});

describe('differenceImage follows the sensitivity cut-off', () => {
  const map = Uint8Array.from([0, 20, 31, 32, 100, 255]);
  const values = (cutoff: number) => [...differenceImage(map, cutoff)].filter((_, i) => i % 4 === 0);
  const alphas = (cutoff: number) => [...differenceImage(map, cutoff)].filter((_, i) => i % 4 === 3);

  it('draws a pixel at or under the cut-off byte black, and a bigger one with its own brightness', () => {
    // The default cut-off 0.1235 is the byte 31 (decision 112): changed from byte 32 up.
    expect(values(0.1235)).toEqual([0, 0, 0, 32, 100, 255]);
  });

  it('a higher cut-off hides more, a lower one shows more', () => {
    expect(values(0.5)).toEqual([0, 0, 0, 0, 0, 255]); // byte 128
    expect(values(0.05)).toEqual([0, 20, 31, 32, 100, 255]); // byte 13: the 20 shows too
    expect(values(0.05).filter((v) => v > 0).length).toBeGreaterThan(values(0.1235).filter((v) => v > 0).length);
  });

  it('is a grey picture, opaque, so black is black', () => {
    const image = differenceImage(Uint8Array.from([0, 100]), 0.1);
    expect([...image]).toEqual([0, 0, 0, 255, 100, 100, 100, 255]);
    expect(alphas(0.2).every((a) => a === 255)).toBe(true);
  });
});

describe('maskUncovered and differenceSize', () => {
  it('pixels the old picture does not fully cover are not compared', () => {
    const map = Uint8Array.from([50, 60, 70]);
    const cover = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 128, 0, 0, 0, 0]);
    expect([...maskUncovered(map, cover)]).toEqual([50, 0, 0]);
  });

  it('keeps the size of a small picture and keeps a large one under the ceiling, in shape', () => {
    expect(differenceSize({ width: 800, height: 600 })).toEqual({ width: 800, height: 600 });
    const big = differenceSize({ width: 4000, height: 3000 });
    expect(big.width * big.height).toBeLessThanOrEqual(DIFFERENCE_MAX_PIXELS);
    expect(big.width / big.height).toBeCloseTo(4 / 3, 2);
  });
});
