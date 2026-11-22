// The drawing of the PNG export (Stage 9 Part D, plan decision 6): the steps of the layout on a
// canvas, by our own code. The same code draws in a worker (an OffscreenCanvas, off the page's
// main thread) and on the page itself, where a browser has no worker.
//
// The colour rule of SPEC section 2: the old words are struck through in red on the old side, the
// new words are highlighted in green on the new side, and yellow is never painted over body text.
// The symbol of a change carries its type as well as its colour.
import { PNG_COLOURS, pngSymbol, pngSymbolColours, type PngLayout } from './pngLayout.ts';

/** The canvas the drawing needs: the one of a worker and the one of the page are the same here. */
export interface PngContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  font: string;
  textBaseline: CanvasTextBaseline;
  fillRect(x: number, y: number, width: number, height: number): void;
  strokeRect(x: number, y: number, width: number, height: number): void;
  beginPath(): void;
  rect(x: number, y: number, width: number, height: number): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  putImageData(image: ImageData, x: number, y: number): void;
  drawImage(image: CanvasImageSource, x: number, y: number, width: number, height: number): void;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  scale(x: number, y: number): void;
}

/** The size of a font, in pixels, out of the font's own words ("bold 18px ..."). */
export function pngFontSize(font: string): number {
  return Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 16);
}

/** The width of a numbered box's badge (the number on the box, as the screen draws it). */
const BADGE_FONT = 'bold 12px sans-serif';
const BADGE_HEIGHT = 18;

/**
 * The width of a box's own stroke (the box is drawn with a stroke of this width, centred on its
 * path). The symbol inside the box is drawn inside the stroke, never over it.
 */
const BOX_STROKE = 4;

/**
 * The side of the symbol's badge inside a box of the given size, in the PNG's own pixels, or 0 when
 * the box is too small to hold one (Stage 11 Part F, decision 201; Stage 11 Part G1, decision 202).
 * The badge is never bigger than the box and never over the box's own stroke.
 */
export function pngSymbolSide(width: number, height: number): number {
  const inner = Math.min(width, height) - BOX_STROKE;
  if (inner < 4) return 0;
  return Math.min(20, inner, Math.max(4, Math.min(width, height) * 0.5));
}

/** Draws the layout: the picture with everything on it. */
export function drawPng(ctx: PngContext, layout: PngLayout, pictures: ReadonlyMap<string, CanvasImageSource>): void {
  ctx.save();
  ctx.fillStyle = PNG_COLOURS.surface;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.textBaseline = 'top';
  for (const op of layout.ops) {
    if (op.kind === 'text') {
      ctx.font = op.font;
      const size = pngFontSize(op.font);
      const width = ctx.measureText(op.text).width;
      if (op.background) {
        ctx.fillStyle = op.background;
        ctx.fillRect(op.x - 1, op.y, width + 2, size * 1.25);
      }
      ctx.fillStyle = op.fill;
      ctx.fillText(op.text, op.x, op.y);
      if (op.strike) {
        // The old words are struck through, in red (the colour rule of SPEC section 2).
        ctx.strokeStyle = op.strike;
        ctx.lineWidth = Math.max(1.5, size / 12);
        ctx.beginPath();
        ctx.moveTo(op.x, op.y + size * 0.62);
        ctx.lineTo(op.x + width, op.y + size * 0.62);
        ctx.stroke();
      }
      continue;
    }
    if (op.kind === 'image') {
      const image = pictures.get(op.id);
      if (image) ctx.drawImage(image, op.x, op.y, op.width, op.height);
      continue;
    }
    if (op.kind === 'box') {
      // The numbered box, as on screen: the type's colour, and the number on it.
      ctx.strokeStyle = op.colour;
      ctx.lineWidth = 4;
      ctx.strokeRect(op.x, op.y, op.width, op.height);
      ctx.font = BADGE_FONT;
      const width = ctx.measureText(`${op.number}`).width;
      const badge = { x: op.x - 2, y: Math.max(0, op.y - BADGE_HEIGHT - 2), width: width + 8, height: BADGE_HEIGHT };
      ctx.fillStyle = PNG_COLOURS.text;
      ctx.fillRect(badge.x, badge.y, badge.width, badge.height);
      ctx.fillStyle = PNG_COLOURS.surface;
      ctx.fillText(`${op.number}`, badge.x + 4, badge.y + 2);
      // The symbol inside the box, as on screen (Stage 11 Part F, decision 201): the type of a change is
      // never told by colour alone. The badge is never bigger than the box and never over the box's own
      // stroke: a box that is only a few pixels wide has no room for one, and the key under the pictures
      // says the type of every change anyway.
      const side = pngSymbolSide(op.width, op.height);
      if (side >= 4) {
        const symbol = pngSymbol(op.type);
        const colours = pngSymbolColours(op.type);
        const at = BOX_STROKE / 2;
        ctx.fillStyle = colours.bg;
        ctx.fillRect(op.x + at, op.y + at, side, side);
        ctx.fillStyle = colours.fg;
        ctx.font = `bold ${Math.round(side * 0.78)}px sans-serif`;
        const mark = ctx.measureText(symbol).width;
        ctx.fillText(symbol, op.x + at + (side - mark) / 2, op.y + at + side * 0.16);
      }
      continue;
    }
    if (op.fill) {
      ctx.fillStyle = op.fill;
      ctx.fillRect(op.x, op.y, op.width, op.height);
    }
    if (op.stroke) {
      ctx.strokeStyle = op.stroke;
      ctx.lineWidth = op.lineWidth ?? 1;
      ctx.strokeRect(op.x, op.y, op.width, op.height);
    }
  }
  ctx.restore();
}
