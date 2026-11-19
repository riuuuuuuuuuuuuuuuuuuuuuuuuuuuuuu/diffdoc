// Changed pixels grouped into numbered areas (plan 3.7, SPEC 3.8 and
// decision 96). Works in the old picture's frame, on the changed-pixel mask.
//
// - Grouping: changed pixels that touch (8 neighbours) are one area; areas
//   closer than the merge distance (the larger of MERGE_MIN_PX and MERGE_SHARE
//   of the shorter side) merge, box against box, until none are.
// - Minimum size: an area needs MIN_AREA_SHARE of the frame's pixels changed,
//   and at least one, counted in the coarser picture's pixels: when the new
//   picture is smaller and sampled up into the old frame, each of its pixels
//   covers scale² frame pixels (SPEC decision 104).
// - Kind, by the ring rule: a ring of unchanged pixels around the box (as wide
//   as the merge distance) gives each picture's main colour there. A side is
//   plain when at least PLAIN_SHARE of the area's changed pixels match that
//   colour within the cut-off, or are fully transparent. Old plain and new not:
//   added. New plain and old not: removed. Otherwise changed.
//   For a small area (SMALL_AREA_SHARE of the picture, SPEC decision 194) the
//   ring's colour does not decide: a side is empty only when it is flat (one
//   colour of its own) and shows the ring's colour, and a side with content of
//   its own is a change however plain the ring around it looks.
// - Numbering: reading order, by box top, then box left.
// - More than MAX_AREAS areas: one changed area covering them all.

import type { Box } from '../../model/file.ts';
import { distance, isChanged, matchLimit, type ChangedMask, type PixelReader } from './measure.ts';
import { MAX_AREAS, MERGE_MIN_PX, MERGE_SHARE, MIN_AREA_SHARE, PLAIN_SHARE, SMALL_AREA_SHARE } from './settings.ts';

export type AreaKind = 'added' | 'removed' | 'changed';

/** An area in the old picture's frame. Box edges inclusive: x0..x1, y0..y1. */
export interface FrameArea {
  readonly kind: AreaKind;
  readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number;
  /** Changed pixels inside it. */
  readonly pixels: number;
}

export const mergeDistance = (width: number, height: number) => Math.max(MERGE_MIN_PX, Math.round(MERGE_SHARE * Math.min(width, height)));
export const minimumPixels = (width: number, height: number) => Math.max(1, Math.round(width * height * MIN_AREA_SHARE));

interface Blob { x0: number; y0: number; x1: number; y1: number; pixels: number }

/** Union-find over indices. */
function finder(n: number) {
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (i: number): number => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; }
    return i;
  };
  return { find, union: (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[rb] = ra; return ra !== rb; } };
}

/** Changed pixels that touch, as blobs: runs of changed pixels row by row, joined across rows (8 neighbours). */
function blobs(mask: ChangedMask, checkCancel: () => void): Blob[] {
  const { width: w, height: h } = mask;
  const runs: number[] = []; // x0, x1, y per run
  const links: number[] = []; // pairs of run indices that touch
  let previous: [number, number] = [0, 0]; // run index range of the previous row
  for (let y = 0; y < h; y++) {
    if (y % 256 === 0) checkCancel();
    const first = runs.length / 3;
    for (let x = 0, p = y * w; x < w; x++, p++) {
      // Eight unchanged pixels at a time where a whole byte of the mask is clear.
      if ((p & 7) === 0 && x + 8 <= w && mask.bits[p >> 3] === 0) { x += 7; p += 7; continue; }
      if (!isChanged(mask, p)) continue;
      const start = x;
      while (x + 1 < w && isChanged(mask, p + 1)) { x++; p++; }
      runs.push(start, x, y);
    }
    const last = runs.length / 3;
    // Two-pointer sweep: a run touches a run above when their spans, widened by one, overlap.
    let k = previous[0];
    for (let r = first; r < last; r++) {
      const a0 = runs[r * 3]!, a1 = runs[r * 3 + 1]!;
      while (k < previous[1] && runs[k * 3 + 1]! < a0 - 1) k++;
      for (let j = k; j < previous[1] && runs[j * 3]! <= a1 + 1; j++) links.push(r, j);
    }
    previous = [first, last];
  }
  const count = runs.length / 3;
  const { find, union } = finder(count);
  for (let i = 0; i < links.length; i += 2) union(links[i]!, links[i + 1]!);
  const byRoot = new Map<number, Blob>();
  for (let r = 0; r < count; r++) {
    const x0 = runs[r * 3]!, x1 = runs[r * 3 + 1]!, y = runs[r * 3 + 2]!, root = find(r);
    const b = byRoot.get(root);
    if (!b) byRoot.set(root, { x0, y0: y, x1, y1: y, pixels: x1 - x0 + 1 });
    else {
      b.x0 = Math.min(b.x0, x0); b.x1 = Math.max(b.x1, x1); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
      b.pixels += x1 - x0 + 1;
    }
  }
  return [...byRoot.values()];
}

/** The gap between two boxes, in pixels, the larger of across and down (0 when they overlap or touch). */
const gap = (a: Blob, b: Blob) => Math.max(0, b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1);

/** Merge blobs closer than `reach`, again and again, until none are. A grid of cells finds near pairs. */
function merge(list: Blob[], reach: number): Blob[] {
  let current = list;
  for (;;) {
    // The cells are as small as the reach, so a blob meets only the blobs that can be near it:
    // two blobs whose gap is under the reach have boxes that reach into each other, so they share
    // a cell whatever the cell is, and the gap test below decides. Bigger cells only add work.
    const cell = Math.max(4, reach);
    const grid = new Map<number, number[]>();
    const { find, union } = finder(current.length);
    let merged = false;
    current.forEach((b, i) => {
      const cx0 = Math.floor((b.x0 - reach) / cell), cx1 = Math.floor((b.x1 + reach) / cell);
      const cy0 = Math.floor((b.y0 - reach) / cell), cy1 = Math.floor((b.y1 + reach) / cell);
      // The area a blob is already in: two blobs in one area are one area, whatever their gap.
      let root = find(i);
      for (let cy = cy0; cy <= cy1; cy++) {
        for (let cx = cx0; cx <= cx1; cx++) {
          const key = cy * 1_000_003 + cx;
          const here = grid.get(key);
          if (!here) { grid.set(key, [i]); continue; }
          for (const j of here) {
            // Blobs already in one area are one area: the gap between them says nothing new.
            if (find(j) === root) continue;
            if (gap(b, current[j]!) < reach && union(j, i)) { merged = true; root = find(i); }
          }
          here.push(i);
        }
      }
    });
    if (!merged) return current;
    const byRoot = new Map<number, Blob>();
    current.forEach((b, i) => {
      const root = find(i), m = byRoot.get(root);
      if (!m) byRoot.set(root, { ...b });
      else {
        m.x0 = Math.min(m.x0, b.x0); m.x1 = Math.max(m.x1, b.x1); m.y0 = Math.min(m.y0, b.y0); m.y1 = Math.max(m.y1, b.y1);
        m.pixels += b.pixels;
      }
    });
    current = [...byRoot.values()];
  }
}

/** Bucket for fully transparent pixels; the others are 4 bits a channel of their straight colour. */
const TRANSPARENT = 4096;

/**
 * The main colour of a picture in the ring around a box, premultiplied: the
 * commonest bucket of its unchanged pixels, averaged. Undefined when the ring
 * is empty (the area reaches every edge of the compared part).
 */
function ringColour(
  at: PixelReader, mask: ChangedMask, b: Blob, covered: Box, reach: number, compared: (x: number, y: number) => boolean,
): Float64Array | undefined {
  const counts = new Uint32Array(TRANSPARENT + 1);
  const sums = new Float64Array((TRANSPARENT + 1) * 4);
  const px = new Float64Array(4);
  const x0 = Math.max(covered.x, b.x0 - reach), x1 = Math.min(covered.x + covered.width - 1, b.x1 + reach);
  const y0 = Math.max(covered.y, b.y0 - reach), y1 = Math.min(covered.y + covered.height - 1, b.y1 + reach);
  let any = false;
  for (let y = y0; y <= y1; y++) {
    const inside = y >= b.y0 && y <= b.y1;
    for (let x = x0; x <= x1; x++) {
      if (inside && x >= b.x0 && x <= b.x1) { x = b.x1; continue; }
      if (isChanged(mask, y * mask.width + x) || !compared(x, y)) continue;
      at(x, y, px);
      const a = px[3]!;
      const key = a === 0 ? TRANSPARENT : ((((px[0]! * 255) / a) >> 4) << 8) | ((((px[1]! * 255) / a) >> 4) << 4) | (((px[2]! * 255) / a) >> 4);
      counts[key] = counts[key]! + 1;
      for (let c = 0; c < 4; c++) sums[key * 4 + c] = sums[key * 4 + c]! + px[c]!;
      any = true;
    }
  }
  if (!any) return undefined;
  let best = 0;
  for (let k = 1; k <= TRANSPARENT; k++) if (counts[k]! > counts[best]!) best = k;
  return Float64Array.from({ length: 4 }, (_, c) => sums[best * 4 + c]! / counts[best]!);
}

/** True when at least PLAIN_SHARE of the area's changed pixels on this side match the main colour at the cut-off, or are fully transparent. */
function plain(at: PixelReader, mask: ChangedMask, b: Blob, main: Float64Array | undefined, match: number): boolean {
  return shareMatching(at, mask, b, main, match) >= PLAIN_SHARE;
}

/**
 * The share of the area's changed pixels on this side that match `main` within `match`, or are fully
 * transparent. 0 when there is no main colour (an empty ring).
 */
function shareMatching(at: PixelReader, mask: ChangedMask, b: Blob, main: Float64Array | undefined, match: number): number {
  if (!main) return 0;
  const px = new Float64Array(4);
  let matching = 0;
  for (let y = b.y0; y <= b.y1; y++) {
    for (let x = b.x0, p = y * mask.width + b.x0; x <= b.x1; x++, p++) {
      if (!isChanged(mask, p)) continue;
      at(x, y, px);
      if (px[3] === 0 || distance(px, main) < match) matching++;
    }
  }
  return matching / b.pixels;
}

export interface GroupInput {
  /** The pixels that count as changed (measure.ts changedMask). */
  readonly mask: ChangedMask;
  /** The cut-off's byte (measure.ts cutoffByte). */
  readonly cut: number;
  /**
   * The areas of the first comparison (the default sensitivity), for a small area's label
   * (SPEC decision 194). Absent in the first comparison itself.
   */
  readonly baseAreas?: readonly FrameArea[];
  /** The part of the frame that was compared (decision 95). */
  readonly covered: Box;
  /** Through a move, which pixels of `covered` were compared; the ring leaves the others out. All of them when absent. */
  readonly compared?: (x: number, y: number) => boolean;
  /** Frame pixels per new-picture pixel, across (measure.ts Frame.scale). */
  readonly scale: number;
  readonly oldAt: PixelReader;
  /** The new picture as read in the old frame. */
  readonly newAt: PixelReader;
  readonly checkCancel?: () => void;
}

/**
 * The kind the area has in the first comparison (SPEC decision 194): a small area's label is the label
 * it has there, so the slider decides which pixels count as changed and which areas there are, and not
 * what a small change is called. The base area with the largest overlap wins; undefined when no base
 * area touches this one (an area that only shows at a tighter slider position).
 */
function baseKind(area: FrameArea, base: readonly FrameArea[]): AreaKind | undefined {
  let best: FrameArea | undefined;
  let bestOverlap = 0;
  for (const other of base) {
    const across = Math.min(area.x1, other.x1) - Math.max(area.x0, other.x0) + 1;
    const down = Math.min(area.y1, other.y1) - Math.max(area.y0, other.y0) + 1;
    const overlap = across > 0 && down > 0 ? across * down : 0;
    if (overlap > bestOverlap) { bestOverlap = overlap; best = other; }
  }
  return best?.kind;
}

/** The areas, numbered in reading order (the array order is the numbering). */
export function groupAreas(input: GroupInput): FrameArea[] {
  const {
    mask, cut, baseAreas, covered, scale, oldAt, newAt, compared = () => true, checkCancel = () => {},
  } = input;
  const match = matchLimit(cut);
  const merging = mergeDistance(covered.width, covered.height);
  const least = minimumPixels(covered.width, covered.height) * Math.max(1, scale * scale);
  const kept = merge(blobs(mask, checkCancel), merging).filter((b) => b.pixels >= least);
  checkCancel();
  if (kept.length > MAX_AREAS) {
    // Decision 96: two very different pictures. One area covering everything that changed.
    const all = kept.reduce((m, b) => ({
      x0: Math.min(m.x0, b.x0), y0: Math.min(m.y0, b.y0), x1: Math.max(m.x1, b.x1), y1: Math.max(m.y1, b.y1), pixels: m.pixels + b.pixels,
    }));
    return [{ kind: 'changed', ...all }];
  }
  const areas = kept.map((b): FrameArea => {
    const oldRing = ringColour(oldAt, mask, b, covered, merging, compared);
    const newRing = ringColour(newAt, mask, b, covered, merging, compared);
    const oldPlain = plain(oldAt, mask, b, oldRing, match);
    const newPlain = plain(newAt, mask, b, newRing, match);
    let kind: AreaKind = oldPlain && !newPlain ? 'added' : newPlain && !oldPlain ? 'removed' : 'changed';
    // SPEC decision 194: a small area's label is the label it has in the first comparison, where the
    // ring's colour was the background's colour and not the slider's cut-off. A big area keeps the
    // plain-region rule at the slider's cut-off: there the rule is right (clear sky, a smooth slope).
    const box = (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1);
    if (baseAreas && box <= SMALL_AREA_SHARE * covered.width * covered.height) {
      kind = baseKind({ kind, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, pixels: b.pixels }, baseAreas) ?? kind;
    }
    return { kind, x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1, pixels: b.pixels };
  });
  return areas.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
}
