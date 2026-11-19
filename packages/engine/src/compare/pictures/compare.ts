// The picture comparison (plan 3.14): two pictures in, the move between them
// (align.ts) and numbered areas out. Knows nothing about file types, so Stage
// 6 can feed it PDF pages and SVG drawings. The image comparer
// (compare/image.ts) turns its findings into cards.

import type { Box, Raster, Size } from '../../model/file.ts';
import { AREA_POSITIONS, type AreaPosition } from '../../model/location.ts';
import { align, type Alignment, type Similarity } from './align.ts';
import { groupAreas, type AreaKind, type FrameArea } from './group.ts';
import {
  changedMask, comparedPixels, cutoffByte, differenceMap, frameAlong, frameFor, framedReader, reader, type ChangedMask, type DifferenceMap, type Frame,
} from './measure.ts';
import { matchPictures } from './match.ts';
import { SENSITIVITY, SHARPEN_MAX_FRAME_PIXELS } from './settings.ts';

export interface PictureOptions {
  /** The cut-off, 0 to 1 (SPEC decision 100). The default is SENSITIVITY. */
  readonly sensitivity?: number;
  /**
   * The pictures' real sizes, when they were compared at reduced size
   * (decision 99): boxes are given in real pixels.
   */
  readonly oldSize?: Size;
  readonly newSize?: Size;
  /** Either picture stores its colour at half size (a JPEG, 4:2:0): colour is compared over 2 × 2 blocks (SPEC decision 106). */
  readonly colourInBlocks?: boolean;
  /** Called between steps and every few hundred rows; throws to stop. */
  readonly checkCancel?: () => void;
}

export interface PictureFinding {
  readonly kind: AreaKind;
  /** Area 1, Area 2, ... in reading order. */
  readonly number: number;
  /** Where the box centre sits on the 3 × 3 grid (SPEC 3.8), in the picture the area is shown on: the old one for removed, else the new one. */
  readonly position: AreaPosition;
  /** The box in each picture's real pixels. */
  readonly oldBox: Box;
  readonly newBox: Box;
  /** The box in each picture's compared pixels (reduced, when it was), for the crops. */
  readonly oldRegion: Box;
  readonly newRegion: Box;
}

export interface PictureComparison {
  readonly findings: readonly PictureFinding[];
  /** Kept for the sensitivity slider (Part E): regrouping reads it instead of comparing again. */
  readonly differenceMap: DifferenceMap;
  /** With the matched pictures, when there are any (decision 124). */
  readonly frame: Frame;
  /** The accepted move, if any (Part D): the views line the pictures up with it (Part F). */
  readonly alignment?: Alignment;
  /**
   * The areas of the first comparison, in the old picture's frame (SPEC decision 194): a small area's
   * label is the label it has there, so the slider does not change what a small change is called.
   */
  readonly baseAreas?: readonly FrameArea[];
}

/** A box in one space, scaled into another of the given size: edges rounded outwards, kept inside. */
function scaleBox(x0: number, y0: number, x1: number, y1: number, sx: number, sy: number, size: Size): Box {
  const left = Math.min(size.width - 1, Math.max(0, Math.floor(x0 * sx)));
  const top = Math.min(size.height - 1, Math.max(0, Math.floor(y0 * sy)));
  const right = Math.min(size.width, Math.max(left + 1, Math.ceil(x1 * sx)));
  const bottom = Math.min(size.height, Math.max(top + 1, Math.ceil(y1 * sy)));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/** A frame box through the move, as the box around its four corners in the new picture: edges rounded outwards, kept inside. */
function movedBox(x0: number, y0: number, x1: number, y1: number, t: Similarity, size: Size): Box {
  const xs: number[] = [], ys: number[] = [];
  for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]] as const) {
    xs.push(t.a * x - t.b * y + t.tx);
    ys.push(t.b * x + t.a * y + t.ty);
  }
  return scaleBox(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 1, 1, size);
}

/** The ninth of the picture holding the box centre (SPEC 3.8; the generator's area_position). */
export function areaPosition(box: Box, size: Size): AreaPosition {
  const col = Math.min(2, Math.floor((3 * (box.x + box.width / 2)) / size.width));
  const row = Math.min(2, Math.floor((3 * (box.y + box.height / 2)) / size.height));
  return AREA_POSITIONS[row * 3 + col]!;
}

const sizeOf = (r: Raster): Size => ({ width: r.width, height: r.height });

/**
 * The changed-pixel mask at the cut-off, grouped into numbered areas, from a difference map. Everything
 * after the map, so the slider can run it again without decoding or aligning (plan 3.12).
 */
function findAreas(
  oldPicture: Raster, newPicture: Raster, frame: Frame, map: DifferenceMap, options: PictureOptions,
  baseAreas?: readonly FrameArea[],
): { readonly findings: PictureFinding[]; readonly areas: FrameArea[] } {
  const checkCancel = options.checkCancel ?? (() => {});
  const cutoff = options.sensitivity ?? SENSITIVITY;
  // The pixels compared: the matched copies when the frame has them (decision 124), else the pictures.
  const po = frame.matched?.old ?? oldPicture, pn = frame.matched?.new ?? newPicture;
  const oldAt = reader(po), newAt = framedReader(pn, frame);
  const mask = changedMask(po, pn, frame, map, cutoffByte(cutoff), checkCancel);
  const areas = groupAreas({
    mask, cut: cutoffByte(cutoff), ...(baseAreas ? { baseAreas } : {}),
    covered: frame.covered, compared: comparedPixels(frame, pn), scale: frame.scale, oldAt, newAt, checkCancel,
  });
  const oldReal = options.oldSize ?? sizeOf(oldPicture), newReal = options.newSize ?? sizeOf(newPicture);
  const finding = (a: FrameArea, k: number): PictureFinding => {
    // Frame boxes are inclusive; from here on a box is x, y, width, height.
    const [x0, y0, x1, y1] = [a.x0, a.y0, a.x1 + 1, a.y1 + 1];
    const oldRegion = scaleBox(x0, y0, x1, y1, 1, 1, sizeOf(oldPicture));
    const newRegion = frame.toNew ? movedBox(x0, y0, x1, y1, frame.toNew, sizeOf(newPicture))
      : scaleBox(x0, y0, x1, y1, 1 / frame.scale, 1 / frame.scale, sizeOf(newPicture));
    const oldBox = scaleBox(x0, y0, x1, y1, oldReal.width / oldPicture.width, oldReal.height / oldPicture.height, oldReal);
    const newBox = scaleBox(newRegion.x, newRegion.y, newRegion.x + newRegion.width, newRegion.y + newRegion.height,
      newReal.width / newPicture.width, newReal.height / newPicture.height, newReal);
    const position = a.kind === 'removed' ? areaPosition(oldBox, oldReal) : areaPosition(newBox, newReal);
    return { kind: a.kind, number: k + 1, position, oldBox, newBox, oldRegion, newRegion };
  };
  return { findings: areas.map(finding), areas };
}

/**
 * The frame the pixels are compared in: through the accepted move, or by the canvas ratio. Decision 124:
 * with different canvas sizes and no move, the new picture comes into the old frame as a copy (an area
 * average when it is larger) and the sharper side is blurred to the fitted softness; kept with the frame,
 * so the slider gives the same areas. Same-size pairs, moved pictures and frames over `maxFramePixels`
 * never get matched pictures.
 */
export function comparisonFrame(
  oldPicture: Raster, newPicture: Raster, alignment: Alignment | undefined, checkCancel: () => void = () => {}, maxFramePixels = SHARPEN_MAX_FRAME_PIXELS,
): Frame {
  if (alignment) return frameAlong(oldPicture, newPicture, alignment.toNew);
  const frame = frameFor(oldPicture, newPicture);
  const sameSize = oldPicture.width === newPicture.width && oldPicture.height === newPicture.height;
  if (sameSize || oldPicture.width * oldPicture.height > maxFramePixels) return frame;
  const matched = matchPictures(oldPicture, newPicture, frame, checkCancel);
  return matched ? { ...frame, matched } : frame;
}

export function comparePictures(oldPicture: Raster, newPicture: Raster, options: PictureOptions = {}): PictureComparison {
  const checkCancel = options.checkCancel ?? (() => {});
  const cutoff = options.sensitivity ?? SENSITIVITY;
  const alignment = align(oldPicture, newPicture, { cut: cutoffByte(cutoff), checkCancel });
  checkCancel();
  const frame = comparisonFrame(oldPicture, newPicture, alignment, checkCancel);
  const map = differenceMap(frame.matched?.old ?? oldPicture, frame.matched?.new ?? newPicture, frame, checkCancel, options.colourInBlocks ?? false);
  checkCancel();
  // The base areas (SPEC decision 194): the areas at the default sensitivity, which decide a small
  // area's label. At the default sensitivity they are the areas of this comparison; at another
  // sensitivity they are made here, so the label of a small area is the same at every one.
  const base = cutoff === SENSITIVITY
    ? undefined
    : findAreas(oldPicture, newPicture, frame, map, { ...options, sensitivity: SENSITIVITY }).areas;
  const found = findAreas(oldPicture, newPicture, frame, map, options, base);
  return {
    findings: found.findings, differenceMap: map, frame, baseAreas: base ?? found.areas, ...(alignment ? { alignment } : {}),
  };
}

/**
 * The same comparison at another cut-off (Part E, plan 3.12): the kept difference map, frame and move are
 * used as they are, so nothing is decoded, aligned or measured again. Only the changed-pixel mask and the
 * grouping run. The move was found at the first cut-off and stays. The frame carries the matched pictures
 * (decision 124), and the fit does not depend on the cut-off (it counts at the slider's lowest one), so
 * every slider position gives the areas a fresh comparison at that cut-off gives. Those copies are what the
 * worker holds beyond the decoded pictures and the map: one old-frame-sized picture, two when the old side
 * was blurred (PRV-6, decision 114).
 *
 * A small area keeps the label it has in the first comparison (SPEC decision 194): the slider decides which
 * pixels count as changed and which areas there are, and not what a small change is called.
 */
export function regroupPictures(
  oldPicture: Raster, newPicture: Raster, comparison: PictureComparison, options: PictureOptions,
): PictureComparison {
  const { frame, differenceMap: map, baseAreas } = comparison;
  const found = findAreas(oldPicture, newPicture, frame, map, options, baseAreas);
  return { ...comparison, findings: found.findings };
}
