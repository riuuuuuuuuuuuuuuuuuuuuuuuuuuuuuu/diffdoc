// The picture views of an SVG pair (Stage 6 Part K2, SPEC decision 154): the two cleaned
// files as pictures, the areas they differ in, and the plain-words line.
//
// The drawing is of the cleaned text, never the user's file, so no script runs and nothing
// is fetched (decision 137). The areas are a view onto the source changes: they are never
// counted, and the line says what the picture shows, which may disagree with the source
// comparison (SPEC 3.9).
//
// The pictures on screen are the cleaned files themselves, drawn by the browser as images;
// the pixels the picture engine compared are let go as soon as it has compared them.

import { useEffect, useRef, useState } from 'react';
import { MESSAGES, formatLocation, type AreaCard, type Box, type PictureDraw, type SvgMapping, type SvgSourceView } from '@diffdoc/engine';
import { drawSvgPair } from './svgPair.ts';
import type { PictureBox, PictureSource } from './PictureView.tsx';
import type { Shown } from './Result.tsx';

/**
 * The id of a picture area. The areas are not change cards and are never counted, so their
 * ids live in their own space, away from the indexes of the change list.
 */
export const SVG_AREA_ID = 1_000_000;

/** What the picture views of an SVG pair show. */
export type SvgPicture =
  | { readonly kind: 'drawing' }
  | {
    readonly kind: 'drawn';
    readonly old: PictureSource;
    readonly new: PictureSource;
    readonly areas: readonly AreaCard[];
    readonly note: string;
  }
  | { readonly kind: 'error'; readonly message: string };

/**
 * Draws both sides of an SVG pair and compares them as pictures (SVG-3, decision 153).
 * The pictures are the cleaned files, drawn by the browser; the pixels the picture engine
 * compared are let go when it is done.
 */
export function useSvgPicture(shown: Shown): SvgPicture | undefined {
  const draw = shown.pictureDraw;
  /**
   * The picture on screen, and the draw it was made from. They go together: when the files are
   * compared again the draw changes, and the picture on screen is the old one until the new one
   * is ready (Stage 11 Part E, SPEC decision 200). **While they do not match, the picture counts
   * as being drawn**, so the export stays off: it would otherwise name the areas of the old
   * comparison over the drawings of the new one.
   */
  const [drawn, setDrawn] = useState<{ readonly draw: PictureDraw; readonly picture: SvgPicture } | undefined>(undefined);
  /**
   * The URLs of the picture on screen. They are let go when that picture is off the screen, and
   * not before: an image that is still loading its URL fails when the URL goes (Stage 9 Part F).
   */
  const urls = useRef<readonly string[]>([]);
  useEffect(() => {
    if (!draw) { setDrawn(undefined); return; }
    let live = true;
    const source = (text: string, name: string): PictureSource => {
      const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
      return { name, size: draw.size, url };
    };
    setDrawn({ draw, picture: { kind: 'drawing' } });
    void drawSvgPair(draw).then((outcome) => {
      if (!live) return;
      if ('failed' in outcome) { setDrawn({ draw, picture: { kind: 'error', message: outcome.failed } }); return; }
      setDrawn({
        draw,
        picture: {
          kind: 'drawn',
          old: source(draw.old, shown.fileDetails.old.name),
          new: source(draw.new, shown.fileDetails.new.name),
          areas: outcome.areas,
          note: outcome.note,
        },
      });
    });
    // The picture on screen is not let go here: it is still on the screen, and its images may
    // still be loading. The picture effect below lets it go when it is off the screen (PRV-6).
    return () => { live = false; };
  }, [draw]); // eslint-disable-line react-hooks/exhaustive-deps
  /**
   * The picture that was on screen is off the screen now (or the result is gone): its URLs can go
   * (PRV-6). The images on it have loaded by then, because the browser takes them off the screen
   * first (Stage 9 Part F).
   */
  useEffect(() => {
    const previous = urls.current;
    const picture = drawn?.picture;
    urls.current = picture?.kind === 'drawn' ? [picture.old.url, picture.new.url].filter((url): url is string => url !== undefined) : [];
    return () => { for (const url of previous) URL.revokeObjectURL(url); };
  }, [drawn]);
  if (!draw) return undefined;
  // The picture on screen is from an older comparison: the new one is being drawn.
  if (!drawn || drawn.draw !== draw) return { kind: 'drawing' };
  return drawn.picture;
}

/** A box in the file's own units, in the drawn picture's pixels (decision 153 (f)). */
function toPixels(box: Box, mapping: SvgMapping): Box {
  return {
    x: box.x * mapping.scaleX + mapping.offsetX,
    y: box.y * mapping.scaleY + mapping.offsetY,
    width: box.width * mapping.scaleX,
    height: box.height * mapping.scaleY,
  };
}

/**
 * The picture areas as the numbered boxes the picture views draw. The areas are a view onto
 * the source changes: they are never in the change list and never counted (SPEC 3.9).
 */
export function svgAreaBoxes(areas: readonly AreaCard[], draw: PictureDraw): PictureBox[] {
  return areas.map((area, index) => {
    const removed = area.type === 'Removed';
    const mapping = removed ? draw.oldMapping : draw.newMapping;
    return {
      id: SVG_AREA_ID + index,
      number: area.location.area,
      type: area.type,
      side: removed ? 'old' : 'new',
      box: toPixels(area.detail.box, mapping),
      name: MESSAGES.svgAreaSelected(formatLocation(area.location), area.label),
    };
  });
}

/** The row of the source view a card is about (NAV-1): the element the card names. */
export function svgRowOf(source: SvgSourceView, index: number): number | undefined {
  const at = source.rows.findIndex((row) => {
    const lines = row.kind === 'pair' ? [row.old, row.new] : row.kind === 'old' ? [row.old] : [row.new];
    return lines.some((line) => line.changes.includes(index));
  });
  return at < 0 ? undefined : at;
}

/** The id of the source view's row, so a card can scroll to it. */
export const svgRowId = (row: number) => `svg-row-${row}`;
