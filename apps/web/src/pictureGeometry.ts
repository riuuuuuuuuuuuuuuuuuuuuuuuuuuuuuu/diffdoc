// The arithmetic of the picture views (Stage 5 Part F1), apart from the screen so it can be tested. One view
// state is shared by both sides: `scale` screen pixels per new-picture pixel, and where the new picture's
// corner (0, 0) sits in the pane. The old picture is placed through the move that lines it up with the new
// one (the alignment of Part D, or the canvas-ratio frame), so the same content point is under the same
// screen point on both sides (plan 3.10).
import type { Box, PictureMove, Size } from '@diffdoc/engine';

export interface View { readonly scale: number; readonly x: number; readonly y: number }
export type Side = 'old' | 'new';

/** The frame the comparison used when nothing was aligned: the new picture's content resized to fit the old canvas, top left to top left (SPEC decision 92). */
export function canvasRatioMove(old: Size, current: Size): PictureMove {
  const scale = Math.min(old.width / current.width, old.height / current.height);
  return { a: 1 / scale, b: 0, tx: 0, ty: 0 };
}

export const applyMove = (m: PictureMove, x: number, y: number): [number, number] => [m.a * x - m.b * y + m.tx, m.b * x + m.a * y + m.ty];

export function invertMove(m: PictureMove): PictureMove {
  const d = m.a * m.a + m.b * m.b;
  const a = m.a / d, b = -m.b / d;
  return { a, b, tx: -(a * m.tx - b * m.ty), ty: -(b * m.tx + a * m.ty) };
}

/** The box around a rectangle after a move. */
export function movedBounds(m: PictureMove, box: Box): Box {
  const corners = [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]] as const;
  const points = corners.map(([x, y]) => applyMove(m, x, y));
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

/** Both pictures in the new picture's pixels: what "fit to pane" must show. */
export function sceneBounds(old: Size, current: Size, move: PictureMove): Box {
  const a = movedBounds(move, { x: 0, y: 0, ...old }), b: Box = { x: 0, y: 0, ...current };
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

export interface Pane { readonly width: number; readonly height: number }

/** The scene centred in the pane, as large as fits. */
export function fitView(scene: Box, pane: Pane): View {
  const scale = Math.min(pane.width / scene.width, pane.height / scene.height);
  return { scale, x: (pane.width - scene.width * scale) / 2 - scene.x * scale, y: (pane.height - scene.height * scale) / 2 - scene.y * scale };
}

/** The CSS matrix that places a side's picture, drawn at its own size from its top left, in the pane. */
export function sideMatrix(view: View, side: Side, move: PictureMove): string {
  const { scale: s, x, y } = view;
  const m = side === 'new' ? { a: 1, b: 0, tx: 0, ty: 0 } : move;
  return `matrix(${s * m.a}, ${s * m.b}, ${-s * m.b}, ${s * m.a}, ${s * m.tx + x}, ${s * m.ty + y})`;
}

/** Screen pixels per own pixel of a side's picture. */
export const sideScale = (view: View, side: Side, move: PictureMove) => (side === 'new' ? view.scale : view.scale * Math.hypot(move.a, move.b));

/** A box on one side, as the box around it on the other side. */
export function counterpart(box: Box, from: Side, move: PictureMove): Box {
  return movedBounds(from === 'old' ? move : invertMove(move), box);
}

export const MAX_PIXEL_SIZE = 32;

/** One zoom step about a pane point, kept between a half of the fit and 32 screen pixels per picture pixel. */
export function zoomAbout(view: View, factor: number, fit: View, px: number, py: number): View {
  const scale = Math.min(MAX_PIXEL_SIZE, Math.max(fit.scale / 2, view.scale * factor));
  const k = scale / view.scale;
  return { scale, x: px - (px - view.x) * k, y: py - (py - view.y) * k };
}

/**
 * The view that brings a box (in new-picture pixels) into sight: unchanged when the box is already inside the
 * pane with a margin; else the same zoom with the box centred, or, when the box is larger than the pane at
 * this zoom, the zoom at which it fills about four fifths of the pane.
 */
export function revealBox(view: View, box: Box, pane: Pane, fit: View, margin = 24): View {
  const left = view.x + box.x * view.scale, top = view.y + box.y * view.scale;
  const inside = left >= margin && top >= margin && left + box.width * view.scale <= pane.width - margin && top + box.height * view.scale <= pane.height - margin;
  if (inside) return view;
  let scale = view.scale;
  if (box.width * scale > pane.width * 0.8 || box.height * scale > pane.height * 0.8) {
    scale = Math.max(fit.scale, Math.min(0.8 * pane.width / box.width, 0.8 * pane.height / box.height));
  }
  return { scale, x: pane.width / 2 - (box.x + box.width / 2) * scale, y: pane.height / 2 - (box.y + box.height / 2) * scale };
}
