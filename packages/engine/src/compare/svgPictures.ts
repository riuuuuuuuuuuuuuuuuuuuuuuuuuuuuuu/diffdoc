// The SVG drawing and the picture comparison of two drawings (SPEC SVG-3, Stage 6
// Part K, decisions 137 and 138).
//
// The drawing: the cleaned text of an SVG file, with the root's size set to the size
// decision 8 sets: the longer side at most 4,000 px and at least 512 px. Both sides
// are drawn at the same size (the old file's), so the picture comparison is a plain
// pixel comparison. The page draws the text in an <img> from a blob URL (decision
// 137); Node draws it with sharp (the answer key).
//
// The boxes: an area's box is in the file's own units, not in the drawn pixels, so a
// box means the same thing whatever size the drawing was made at. The mapping between
// the two is the SVG's own viewBox mapping, the one the browser applies when it draws
// the file.

import type { AreaCard } from '../model/change.ts';
import type { Box, Raster, Size } from '../model/file.ts';
import { MESSAGES } from '../model/messages.ts';
import type { SvgElement, SvgMapping } from '../model/picture.ts';
import { comparePictures, type PictureOptions, type PictureFinding } from './pictures/compare.ts';
import { crop } from './pictures/crop.ts';

/** The longest side a drawing may have (decision 8). */
export const SVG_DRAW_MAX = 4000;

/** The shortest side a drawing may have (decision 8): a small SVG is drawn bigger, so there is something to compare. */
export const SVG_DRAW_MIN = 512;

/** The size an SVG with no size of its own is drawn at (the browser's default size for an image). */
const DEFAULT_CANVAS: Size = { width: 300, height: 150 };

/** A number in an attribute: a plain number, in user units. "400px" and "50%" are not plain numbers. */
function numberOf(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const text = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return undefined;
  const number = Number(text);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

/** The viewBox of an SVG, when it has a usable one. */
function viewBoxOf(root: SvgElement): Size | undefined {
  const value = root.attributes['viewBox'];
  if (value === undefined) return undefined;
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return undefined;
  const width = parts[2]!, height = parts[3]!;
  if (width <= 0 || height <= 0) return undefined;
  return { width, height };
}

/**
 * The canvas of an SVG: the size its own width and height ask for, or its viewBox when
 * it names no size of its own. A file that names neither is drawn at the browser's
 * default size for an image.
 */
export function svgCanvasSize(root: SvgElement): Size {
  const width = numberOf(root.attributes['width']);
  const height = numberOf(root.attributes['height']);
  if (width !== undefined && height !== undefined) return { width, height };
  return viewBoxOf(root) ?? DEFAULT_CANVAS;
}

/**
 * The size both sides of an SVG pair are drawn at (decision 8): the canvas at its own
 * size, with the longer side at most 4,000 px and at least 512 px. A canvas too big is
 * scaled down, so a file cannot ask for a canvas no machine could hold; a canvas too
 * small is scaled up, so there is something to compare.
 */
export function svgDrawingSize(canvas: Size): Size {
  const longer = Math.max(canvas.width, canvas.height);
  const scale = longer > SVG_DRAW_MAX ? SVG_DRAW_MAX / longer : longer < SVG_DRAW_MIN ? SVG_DRAW_MIN / longer : 1;
  return {
    width: Math.max(1, Math.round(canvas.width * scale)),
    height: Math.max(1, Math.round(canvas.height * scale)),
  };
}

/**
 * The cleaned text with the root's size set to the drawn size, so the browser (and Node)
 * draw it at exactly that size. The text is the cleaned text: no script in it and
 * nothing from outside the file (decision 137).
 */
export function svgDrawingText(cleaned: string, size: Size): string {
  return cleaned.replace(/<svg\b([^>]*)>/, (_whole, attributes: string) => {
    const rest = attributes
      .replace(/\s(?:width|height)\s*=\s*"[^"]*"/g, '')
      .replace(/\s(?:width|height)\s*=\s*'[^']*'/g, '');
    return `<svg${rest} width="${size.width}" height="${size.height}">`;
  });
}

/**
 * How the drawn picture's pixels map back to the file's own units: the SVG's own viewBox
 * mapping, as the browser applies it when it draws the file. The file's units are the
 * viewBox's units, or the canvas's own pixels when the file has no viewBox.
 */
export function svgMapping(root: SvgElement, drawn: Size): SvgMapping {
  const box = viewBoxOf(root);
  if (!box) return { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 };
  const ratio = (root.attributes['preserveAspectRatio'] ?? '').trim();
  const align = ratio.split(/\s+/)[0] ?? '';
  if (align === 'none') {
    return { scaleX: drawn.width / box.width, scaleY: drawn.height / box.height, offsetX: 0, offsetY: 0 };
  }
  const slice = ratio.includes('slice');
  const scale = slice
    ? Math.max(drawn.width / box.width, drawn.height / box.height)
    : Math.min(drawn.width / box.width, drawn.height / box.height);
  const width = box.width * scale, height = box.height * scale;
  const offsetX = align.includes('xMin') ? 0 : align.includes('xMax') ? drawn.width - width : (drawn.width - width) / 2;
  const offsetY = align.includes('YMin') ? 0 : align.includes('YMax') ? drawn.height - height : (drawn.height - height) / 2;
  return { scaleX: scale, scaleY: scale, offsetX, offsetY };
}

/** A box in the drawn pixels, in the file's own units. */
function toUnits(box: Box, mapping: SvgMapping): Box {
  return {
    x: Math.round((box.x - mapping.offsetX) / mapping.scaleX),
    y: Math.round((box.y - mapping.offsetY) / mapping.scaleY),
    width: Math.max(1, Math.round(box.width / mapping.scaleX)),
    height: Math.max(1, Math.round(box.height / mapping.scaleY)),
  };
}

/** One area of the picture view: the same card an image area is, with its box in the file's units. */
function areaCard(
  finding: PictureFinding, oldPicture: Raster, newPicture: Raster,
  mapping: { readonly old: SvgMapping; readonly new: SvgMapping },
): AreaCard {
  const removed = finding.kind === 'removed';
  const box = toUnits(removed ? finding.oldBox : finding.newBox, removed ? mapping.old : mapping.new);
  const crops = { old: crop(oldPicture, finding.oldRegion), new: crop(newPicture, finding.newRegion) };
  const common = {
    contentType: 'Image', significance: 'Major',
    location: { kind: 'area', area: finding.number, position: finding.position },
  } as const;
  switch (finding.kind) {
    case 'added': return { type: 'Added', label: 'Area added', ...common, detail: { box, crops } };
    case 'removed': return { type: 'Removed', label: 'Area removed', ...common, detail: { box, crops } };
    case 'changed': return { type: 'Modified', label: 'Area changed', ...common, detail: { box, crops } };
  }
}

/** The areas of two drawn SVGs, and the plain-words line that says what the picture shows (SPEC 3.9). */
export interface SvgDrawingComparison {
  readonly areas: readonly AreaCard[];
  readonly note: string;
}

/**
 * Compare two drawn SVGs as pictures (SVG-3). The areas are a view onto the source changes
 * and are never counted (SPEC 3.9): the count comes from the source comparison.
 */
export function compareSvgDrawings(
  oldPicture: Raster, newPicture: Raster,
  mapping: { readonly old: SvgMapping; readonly new: SvgMapping },
  options: PictureOptions = {},
): SvgDrawingComparison {
  const comparison = comparePictures(oldPicture, newPicture, options);
  const areas = comparison.findings.map((finding) => areaCard(finding, oldPicture, newPicture, mapping));
  return {
    areas,
    note: areas.length === 0 ? MESSAGES.svgLooksIdentical : MESSAGES.svgAreasDiffer(areas.length),
  };
}
