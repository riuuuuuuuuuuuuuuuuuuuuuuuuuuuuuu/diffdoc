// The alignment (plan 3.8): estimate, refine, accept or reject.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Raster } from '../../model/file.ts';
import { align, type Similarity } from './align.ts';
import { cutoffByte } from './measure.ts';
import { SENSITIVITY } from './settings.ts';

type Rgb = readonly [number, number, number];
const BG: Rgb = [244, 241, 234];

/** Shapes on a plain background, defined on the whole plane: ellipses, boxes and triangles of several colours. */
interface Shape { kind: 'ellipse' | 'box' | 'triangle'; x: number; y: number; w: number; h: number; colour: Rgb }

function shapes(width: number, height: number, seed = 5): Shape[] {
  let s = seed;
  const next = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
  const colours: Rgb[] = [[30, 111, 217], [210, 50, 50], [46, 158, 91], [40, 40, 40], [230, 180, 20], [155, 63, 181]];
  return Array.from({ length: 14 }, (_, i) => ({
    kind: (['ellipse', 'box', 'triangle'] as const)[i % 3]!,
    x: width * (0.2 + 0.55 * next()), y: height * (0.2 + 0.55 * next()),
    w: width * (0.04 + 0.1 * next()), h: height * (0.04 + 0.12 * next()),
    colour: colours[i % colours.length]!,
  }));
}

function colourAt(list: readonly Shape[], x: number, y: number): Rgb {
  let c = BG;
  for (const s of list) {
    const u = (x - s.x) / s.w, v = (y - s.y) / s.h;
    const hit = s.kind === 'ellipse' ? u * u + v * v <= 1
      : s.kind === 'box' ? Math.abs(u) <= 1 && Math.abs(v) <= 1
      : v >= -1 && v <= 1 && Math.abs(u) <= (v + 1) / 2;
    if (hit) c = s.colour;
  }
  return c;
}

/**
 * A picture of the scene seen through `toOld` (a new-picture point to the old
 * picture's point), 2 × 2 samples a pixel. Outside the old canvas is background.
 */
function render(width: number, height: number, list: readonly Shape[], toOld: (x: number, y: number) => [number, number] = (x, y) => [x, y]): Raster {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0];
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
        const [px, py] = toOld(x + ox, y + oy);
        const c = px >= 0 && py >= 0 && px < width && py < height ? colourAt(list, px, py) : BG;
        for (let k = 0; k < 3; k++) sum[k] = sum[k]! + c[k]!;
      }
      data.set([sum[0]! / 4, sum[1]! / 4, sum[2]! / 4, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

/** The move q = scale × turn(degrees) × (p - centre) + centre + (dx, dy), and the picture it gives. */
function moved(width: number, height: number, list: readonly Shape[], m: { dx?: number; dy?: number; scale?: number; degrees?: number }) {
  const { dx = 0, dy = 0, scale = 1, degrees = 0 } = m;
  const t = (degrees * Math.PI) / 180, a = scale * Math.cos(t), b = scale * Math.sin(t), cx = width / 2, cy = height / 2;
  const truth: Similarity = { a, b, tx: cx + dx - (a * cx - b * cy), ty: cy + dy - (b * cx + a * cy) };
  const d = a * a + b * b;
  const toOld = (x: number, y: number): [number, number] => {
    const X = x - truth.tx, Y = y - truth.ty;
    return [(a * X + b * Y) / d, (a * Y - b * X) / d];
  };
  return { picture: render(width, height, list, toOld), truth };
}

/** The largest distance, in new-picture pixels, between where two moves put the old picture's corners. */
function cornerError(found: Similarity, truth: Similarity, width: number, height: number): number {
  const at = (s: Similarity, x: number, y: number) => [s.a * x - s.b * y + s.tx, s.b * x + s.a * y + s.ty] as const;
  return Math.max(...([[0, 0], [width, 0], [0, height], [width, height]] as const).map(([x, y]) => {
    const [p, q] = [at(found, x, y), at(truth, x, y)];
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  }));
}

const W = 480, H = 360;
const SCENE = shapes(W, H);
const OLD = render(W, H, SCENE);
const options = { cut: cutoffByte(SENSITIVITY) };

test('a shifted picture: the move is found, within half a pixel at every corner', () => {
  const { picture, truth } = moved(W, H, SCENE, { dx: 23, dy: -11 });
  const found = align(OLD, picture, options);
  assert.ok(found);
  assert.equal(found.frame, 'canvas');
  assert.ok(cornerError(found.toNew, truth, W, H) < 0.5);
  assert.deepEqual([found.dx, found.dy, found.scale * 100, found.degrees].map((v) => Math.round(v) + 0), [23, -11, 100, 0]);
});

test('the same picture, or one with only a local edit, is no move', () => {
  assert.equal(align(OLD, { ...OLD, data: OLD.data.slice() }, options), undefined);
  const edited = render(W, H, [...SCENE, { kind: 'box', x: 100, y: 100, w: 30, h: 20, colour: [0, 200, 200] }]);
  assert.equal(align(OLD, edited, options), undefined);
});

test('a move that does not halve the changed pixels is rejected: a different picture is no move', () => {
  const other = render(W, H, shapes(W, H, 99));
  assert.equal(align(OLD, other, options), undefined);
});

test('plain pictures and pictures under 32 pixels a side are not aligned', () => {
  const plain = render(W, H, []);
  assert.equal(align(plain, render(W, H, [{ kind: 'box', x: 50, y: 50, w: 10, h: 10, colour: [0, 0, 0] }]), options), undefined);
  const small = render(31, 40, shapes(31, 40));
  assert.equal(align(small, render(31, 40, shapes(31, 40), (x, y) => [x - 2, y]), options), undefined);
});

export { cornerError, moved, render, shapes };
