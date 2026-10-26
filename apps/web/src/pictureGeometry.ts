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
 * The view that brings a box (in new-picture pixels) into sight. At the fit nothing moves: the whole picture is
 * already in the pane. Zoomed in, a box (the box itself, not its label) that is inside the pane leaves the view
 * alone; one partly or wholly outside is moved in by the least that gives it a margin; one larger than the pane
 * gets the zoom at which it fills about four fifths of the pane, centred (SPEC decision 125).
 */
export function revealBox(view: View, box: Box, pane: Pane, fit: View, margin = 16): View {
  if (Math.abs(view.scale - fit.scale) <= fit.scale * 1e-6) return view;
  const left = view.x + box.x * view.scale, top = view.y + box.y * view.scale;
  const width = box.width * view.scale, height = box.height * view.scale;
  if (left >= 0 && top >= 0 && left + width <= pane.width && top + height <= pane.height) return view;
  if (width > pane.width * 0.8 || height > pane.height * 0.8) {
    const scale = Math.max(fit.scale, Math.min(0.8 * pane.width / box.width, 0.8 * pane.height / box.height));
    return { scale, x: pane.width / 2 - (box.x + box.width / 2) * scale, y: pane.height / 2 - (box.y + box.height / 2) * scale };
  }
  const push = (start: number, length: number, room: number) => {
    const m = Math.min(margin, (room - length) / 2);
    return start < m ? m - start : start + length > room - m ? room - m - start - length : 0;
  };
  return { ...view, x: view.x + push(left, width, pane.width), y: view.y + push(top, height, pane.height) };
}

/** A rectangle in pane pixels. */
export type Rect = Box;

/** The pane rectangle of a box that is given in a side's own picture pixels. */
export function paneRect(view: View, side: Side, move: PictureMove, box: Box): Rect {
  const b = side === 'new' ? box : movedBounds(move, box);
  return { x: view.x + b.x * view.scale, y: view.y + b.y * view.scale, width: b.width * view.scale, height: b.height * view.scale };
}

export const LABEL_HEIGHT = 17;
/** The width of a number label, in screen pixels: the label is given this width, so the arithmetic and the screen agree. */
export const labelWidth = (text: string) => 10 + 7 * text.length;
const LABEL_GAP = 2;

export interface LabelRequest { readonly id: string; readonly rect: Rect; readonly text: string; readonly selected: boolean }
export interface LabelPlace { readonly x: number; readonly y: number; readonly width: number }

const apart = (a: Rect, b: Rect) =>
  a.x + a.width + LABEL_GAP <= b.x || b.x + b.width + LABEL_GAP <= a.x || a.y + a.height + LABEL_GAP <= b.y || b.y + b.height + LABEL_GAP <= a.y;

/**
 * Where each number label goes, or none. A label is drawn only when it lies wholly inside the pane and touches no
 * other label, so none is cut off and none runs into another; the choices are, in order, above the box, inside
 * its top left corner (a box big enough to hold it) and below it. The selected box has its label first, and moved
 * into the pane when it must be, but only while its box is at least partly inside the pane: a box out of sight has
 * no label, not even the selected one. The rest are tried largest box first, then in the order given, so the result
 * depends on the view and nothing else (SPEC decision 125).
 */
export function placeLabels(requests: readonly LabelRequest[], pane: Pane): Map<string, LabelPlace> {
  const placed = new Map<string, LabelPlace>();
  const taken: Rect[] = [];
  const order = requests.map((r, k) => ({ r, k })).sort((a, b) =>
    Number(b.r.selected) - Number(a.r.selected) || b.r.rect.width * b.r.rect.height - a.r.rect.width * a.r.rect.height || a.k - b.k);
  const clamp = (v: number, low: number, high: number) => Math.max(low, Math.min(high, v));
  for (const { r } of order) {
    const { rect } = r, width = labelWidth(r.text), height = LABEL_HEIGHT;
    const seen = rect.x < pane.width && rect.x + rect.width > 0 && rect.y < pane.height && rect.y + rect.height > 0;
    if (!seen) continue;
    const x = clamp(rect.x, 0, pane.width - width);
    const candidates = [
      { x, y: rect.y - height },
      ...(rect.width >= width && rect.height >= height ? [{ x, y: rect.y }] : []),
      { x, y: rect.y + rect.height },
    ];
    const fits = (c: { x: number; y: number }) => c.y >= 0 && c.y + height <= pane.height && c.x >= 0 && c.x + width <= pane.width
      && taken.every((t) => apart({ x: c.x, y: c.y, width, height }, t))
      && (r.selected || (c.x < rect.x + rect.width && c.x + width > rect.x));
    let at = candidates.find(fits);
    if (!at && r.selected) at = { x, y: clamp(candidates[0]!.y, 0, pane.height - height) };
    if (!at) continue;
    placed.set(r.id, { x: at.x, y: at.y, width });
    taken.push({ x: at.x, y: at.y, width, height });
  }
  return placed;
}
