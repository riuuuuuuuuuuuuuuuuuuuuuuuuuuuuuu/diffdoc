// The symbol inside a box in the PNG and the HTML exports (Stage 11 Part F, decision 201; Stage 11
// Part G1, decision 202): the type of a change is never told by colour alone, and the badge never
// covers more of the picture than the box itself marks.
import { describe, expect, it } from 'vitest';
import { drawPng, pngSymbolSide, type PngContext } from './pngDraw.ts';
import { symbolFits } from './html.ts';
import { PNG_COLOURS, type PngLayout } from './pngLayout.ts';

/** A context that records what is drawn, so the test can say where the badge is. */
function recorder() {
  const rects: { x: number; y: number; width: number; height: number; fill: string }[] = [];
  const strokes: { x: number; y: number; width: number; height: number; colour: string; lineWidth: number }[] = [];
  const texts: { text: string; x: number; y: number }[] = [];
  const ctx = {
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textBaseline: 'top' as CanvasTextBaseline,
    fillRect(x: number, y: number, width: number, height: number) { rects.push({ x, y, width, height, fill: String(this.fillStyle) }); },
    strokeRect(x: number, y: number, width: number, height: number) { strokes.push({ x, y, width, height, colour: String(this.strokeStyle), lineWidth: this.lineWidth }); },
    beginPath() {}, rect() {}, moveTo() {}, lineTo() {}, stroke() {},
    fillText(text: string, x: number, y: number) { texts.push({ text, x, y }); },
    measureText(text: string) { return { width: text.length * 8 }; },
    putImageData() {}, drawImage() {}, save() {}, restore() {}, translate() {}, scale() {},
  };
  return { ctx: ctx as unknown as PngContext, rects, strokes, texts };
}

/** A layout with one box of the given size, at the top left of the picture. */
const layoutWith = (width: number, height: number): PngLayout => ({
  width: 1600, height: 900,
  ops: [{ kind: 'box', x: 100, y: 200, width, height, colour: PNG_COLOURS.dotYellow, number: 1, type: 'Modified' }],
  pictures: [], boxes: [], key: [], leftOut: [], cutLine: undefined,
} as unknown as PngLayout);

describe('the symbol inside a box in the PNG export (decision 201, decision 202)', () => {
  it('a big box carries its symbol, inside the box and not over its stroke', () => {
    const { ctx, rects, texts } = recorder();
    drawPng(ctx, layoutWith(120, 90), new Map());
    // The badge is the type's tint; the number's own badge is the text colour.
    const badge = rects.find((r) => r.fill === PNG_COLOURS.yellowBg);
    expect(badge).toBeDefined();
    // Inside the box: at least the stroke's width away from every edge.
    expect(badge!.x).toBeGreaterThanOrEqual(100 + 2);
    expect(badge!.y).toBeGreaterThanOrEqual(200 + 2);
    expect(badge!.x + badge!.width).toBeLessThanOrEqual(100 + 120 - 2);
    expect(badge!.y + badge!.height).toBeLessThanOrEqual(200 + 90 - 2);
    // The symbol itself is drawn.
    expect(texts.map((t) => t.text)).toContain('~');
  });

  it('a box too small to hold a symbol gets no badge, and its stroke is whole', () => {
    const { ctx, rects, strokes, texts } = recorder();
    drawPng(ctx, layoutWith(6, 28), new Map());
    // No badge of the type's tint: the box is only a few pixels wide.
    expect(rects.some((r) => r.fill === PNG_COLOURS.yellowBg)).toBe(false);
    expect(texts.map((t) => t.text)).not.toContain('~');
    // The box's own stroke is drawn, and it is the only stroke.
    expect(strokes).toHaveLength(1);
    expect(strokes[0]!.width).toBe(6);
  });

  it('the badge is never bigger than the box it is in', () => {
    for (const [width, height] of [[6, 28], [10, 10], [12, 40], [30, 30], [120, 90]] as const) {
      const { ctx, rects } = recorder();
      drawPng(ctx, layoutWith(width, height), new Map());
      const badge = rects.find((r) => r.fill === PNG_COLOURS.yellowBg);
      if (!badge) continue;
      expect(badge.width).toBeLessThanOrEqual(Math.min(width, height));
      expect(badge.height).toBeLessThanOrEqual(Math.min(width, height));
      // The badge is inside the stroke of the box.
      expect(badge.x).toBeGreaterThanOrEqual(102);
      expect(badge.x + badge.width).toBeLessThanOrEqual(100 + width - 2);
    }
  });

  it('the size of the badge is decided by the box alone', () => {
    // A box too small for a badge: no badge at all.
    expect(pngSymbolSide(6, 28)).toBe(0);
    expect(pngSymbolSide(2, 2)).toBe(0);
    // A box that can hold one: the badge is inside the box and inside its stroke.
    const side = pngSymbolSide(12, 40);
    expect(side).toBeGreaterThanOrEqual(4);
    expect(side).toBeLessThanOrEqual(8);
    expect(pngSymbolSide(120, 90)).toBe(20);
  });
});

describe('the symbol inside a box in the HTML export (decision 201, decision 202)', () => {
  it('a box that can hold the badge gets it, and a small box does not', () => {
    // A picture 1920 px wide: a badge of 1.4% of it is 27 px.
    expect(symbolFits({ width: 60, height: 60 }, 1920)).toBe(true);
    expect(symbolFits({ width: 15, height: 73 }, 1920)).toBe(false);
    expect(symbolFits({ width: 600, height: 12 }, 1920)).toBe(false);
  });
});
