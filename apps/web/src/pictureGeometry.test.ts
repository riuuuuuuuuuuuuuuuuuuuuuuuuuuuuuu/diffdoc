// The arithmetic of the picture views (pictureGeometry.ts).
import { describe, expect, it } from 'vitest';
import { LABEL_HEIGHT, applyMove, canvasRatioMove, counterpart, fitView, invertMove, labelWidth, paneRect, placeLabels, revealBox, sceneBounds, sideMatrix, sideScale, zoomAbout, type LabelRequest } from './pictureGeometry.ts';

const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 9);

describe('the move that lines the old picture up with the new one', () => {
  it('canvas ratio: the new picture is resized to fit the old canvas, top left to top left', () => {
    // a half-size new picture: one old pixel is half a new pixel
    expect(canvasRatioMove({ width: 800, height: 600 }, { width: 400, height: 300 })).toEqual({ a: 0.5, b: 0, tx: 0, ty: 0 });
    // a wider new picture is limited by its width: 800 old pixels cover 1600 new ones
    expect(canvasRatioMove({ width: 800, height: 600 }, { width: 1600, height: 900 }).a).toBeCloseTo(2);
  });

  it('inverts', () => {
    const m = { a: 0.9, b: 0.2, tx: 13, ty: -7 };
    const [x, y] = applyMove(m, 30, 40);
    const [bx, by] = applyMove(invertMove(m), x, y);
    near(bx, 30); near(by, 40);
  });
});

describe('fit and the shared view', () => {
  const move = { a: 1, b: 0, tx: 0, ty: 0 };
  it('fits the scene in the pane and centres it', () => {
    const scene = sceneBounds({ width: 800, height: 600 }, { width: 800, height: 600 }, move);
    expect(fitView(scene, { width: 400, height: 400 })).toEqual({ scale: 0.5, x: 0, y: 50 });
  });

  it('a moved old picture that sticks out is part of the scene', () => {
    const scene = sceneBounds({ width: 100, height: 100 }, { width: 100, height: 100 }, { a: 1, b: 0, tx: 20, ty: -10 });
    expect(scene).toEqual({ x: 0, y: -10, width: 120, height: 110 });
  });

  it('the same content point lands on the same screen point on both sides', () => {
    const move = { a: 1.25 * Math.cos(0.1), b: 1.25 * Math.sin(0.1), tx: 14, ty: -6 };
    const view = { scale: 0.7, x: 33, y: 21 };
    const screen = (matrix: string, x: number, y: number) => {
      const [a, b, c, d, e, f] = matrix.slice(7, -1).split(', ').map(Number) as [number, number, number, number, number, number];
      return [a * x + c * y + e, b * x + d * y + f];
    };
    const [ox, oy] = [120, 80];
    const [nx, ny] = applyMove(move, ox, oy);
    const fromOld = screen(sideMatrix(view, 'old', move), ox, oy), fromNew = screen(sideMatrix(view, 'new', move), nx, ny);
    near(fromOld[0]!, fromNew[0]!); near(fromOld[1]!, fromNew[1]!);
    near(sideScale(view, 'old', move), 0.7 * 1.25);
  });

  it('a box on one side is the box around its place on the other', () => {
    const move = { a: 2, b: 0, tx: 10, ty: 0 };
    expect(counterpart({ x: 5, y: 5, width: 10, height: 10 }, 'old', move)).toEqual({ x: 20, y: 10, width: 20, height: 20 });
    expect(counterpart({ x: 20, y: 10, width: 20, height: 20 }, 'new', move)).toEqual({ x: 5, y: 5, width: 10, height: 10 });
  });
});

describe('zoom and reveal', () => {
  const fit = { scale: 0.5, x: 0, y: 0 };
  it('zooms about a point, which stays put', () => {
    const next = zoomAbout({ scale: 1, x: 10, y: 20 }, 2, fit, 100, 100);
    expect(next.scale).toBe(2);
    near((100 - next.x) / next.scale, (100 - 10) / 1);
  });

  it('is kept between half the fit and 32 screen pixels per picture pixel', () => {
    expect(zoomAbout({ scale: 1, x: 0, y: 0 }, 1000, fit, 0, 0).scale).toBe(32);
    expect(zoomAbout({ scale: 1, x: 0, y: 0 }, 0.0001, fit, 0, 0).scale).toBe(0.25);
  });

  it('at the fit nothing moves, whatever the box (the whole picture is in the pane already)', () => {
    const atFit = { scale: 0.29, x: 12, y: 40 }, pane = { width: 400, height: 300 };
    // a box right at the corner of the pane, and one the margin check used to push about
    for (const box of [{ x: 0, y: 0, width: 20, height: 20 }, { x: 1000, y: 800, width: 20, height: 20 }]) {
      expect(revealBox(atFit, box, pane, { scale: 0.29, x: 12, y: 40 })).toBe(atFit);
    }
  });

  it('zoomed in, leaves a box inside the pane alone, whatever its margin', () => {
    const view = { scale: 1, x: 0, y: 0 }, pane = { width: 400, height: 300 };
    expect(revealBox(view, { x: 100, y: 100, width: 50, height: 50 }, pane, fit)).toBe(view);
    expect(revealBox(view, { x: 0, y: 0, width: 50, height: 50 }, pane, fit)).toBe(view);
    expect(revealBox(view, { x: 350, y: 250, width: 50, height: 50 }, pane, fit)).toBe(view);
  });

  it('zoomed in, moves a box that is outside the pane in by the least that gives it a margin, at the same zoom', () => {
    const view = { scale: 1, x: 0, y: 0 }, pane = { width: 400, height: 300 };
    // wholly below and to the right: only as far as the margin of 16 needs
    const moved = revealBox(view, { x: 900, y: 700, width: 50, height: 50 }, pane, fit);
    expect(moved.scale).toBe(1);
    near(moved.x, 400 - 16 - 950); near(moved.y, 300 - 16 - 750);
    // partly outside on the left only: moves along x only
    const left = revealBox({ scale: 1, x: -30, y: 0 }, { x: 10, y: 100, width: 50, height: 50 }, pane, fit);
    near(left.x, 6); expect(left.y).toBe(0);
  });

  it('zooms out to a box bigger than the pane', () => {
    const next = revealBox({ scale: 1, x: 0, y: 0 }, { x: 0, y: 0, width: 1000, height: 100 }, { width: 400, height: 300 }, { scale: 0.1, x: 0, y: 0 });
    near(next.scale, 0.32);
  });
});

describe('number labels', () => {
  const pane = { width: 400, height: 300 };
  const request = (id: string, x: number, y: number, width = 60, height = 40, selected = false, text = '1 +'): LabelRequest => ({ id, rect: { x, y, width, height }, text, selected });
  const rect = (r: { x: number; y: number; width: number }) => ({ x: r.x, y: r.y, width: r.width, height: LABEL_HEIGHT });
  const inside = (r: { x: number; y: number; width: number }) => r.x >= 0 && r.y >= 0 && r.x + r.width <= pane.width && r.y + LABEL_HEIGHT <= pane.height;
  const touching = (a: ReturnType<typeof rect>, b: ReturnType<typeof rect>) =>
    a.x < b.x + b.width + 2 && b.x < a.x + a.width + 2 && a.y < b.y + b.height + 2 && b.y < a.y + a.height + 2;

  it('goes above its box, left edges together', () => {
    expect(placeLabels([request('a', 100, 100)], pane).get('a')).toEqual({ x: 100, y: 100 - LABEL_HEIGHT, width: labelWidth('1 +') });
  });

  it('is never cut off at the top: with no room above it goes inside the box, or below a box too small to hold it', () => {
    expect(placeLabels([request('a', 100, 4)], pane).get('a')).toMatchObject({ x: 100, y: 4 });
    expect(placeLabels([request('a', 100, 4, 20, 10)], pane).get('a')).toMatchObject({ x: 100, y: 14 });
  });

  it('is never cut off at the sides or the bottom either', () => {
    const right = placeLabels([request('a', 380, 100, 60, 40)], pane).get('a')!;
    expect(inside(right)).toBe(true);
    const bottom = placeLabels([request('a', 100, 280, 30, 30)], pane).get('a')!;
    expect(inside(bottom)).toBe(true);
  });

  it('a box wholly outside the pane has no label, the selected one included', () => {
    expect(placeLabels([request('a', 500, 100)], pane).has('a')).toBe(false);
    expect(placeLabels([request('a', 500, 100, 60, 40, true)], pane).has('a')).toBe(false);
    expect(placeLabels([request('a', -80, 100, 60, 40, true)], pane).has('a')).toBe(false);
  });

  it('a selected box partly inside the pane keeps its label, put inside the pane', () => {
    const at = placeLabels([request('a', 380, 100, 60, 40, true)], pane).get('a')!;
    expect(inside(at)).toBe(true);
    const edge = placeLabels([request('a', -50, 100, 60, 40, true)], pane).get('a')!;
    expect(inside(edge)).toBe(true);
  });

  it('is dropped when it would touch another label; the selected one is kept, and stays clear of the rest', () => {
    // 40 boxes in a tight grid: the labels cannot all fit
    const many = Array.from({ length: 40 }, (_, k) => request(`b${k}`, 10 + (k % 8) * 12, 30 + Math.floor(k / 8) * 12, 8, 8, k === 17, `${k + 1} +`));
    const placed = placeLabels(many, pane);
    expect(placed.has('b17')).toBe(true);
    expect(placed.size).toBeLessThan(40);
    const all = [...placed.values()];
    for (const a of all) expect(inside(a)).toBe(true);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(touching(rect(all[i]!), rect(all[j]!))).toBe(false);
  });

  it('depends only on its input: the same view gives the same labels, in any order of the requests that keeps the box order', () => {
    const many = Array.from({ length: 60 }, (_, k) => request(`b${k}`, (k * 37) % 360, (k * 53) % 260, 10 + (k % 5) * 6, 10 + (k % 3) * 8, false, `${k + 1} ~`));
    expect([...placeLabels(many, pane)]).toEqual([...placeLabels(many, pane)]);
  });

  it('paneRect puts a box through the view, and an old-side box through the move', () => {
    expect(paneRect({ scale: 2, x: 10, y: 20 }, 'new', { a: 1, b: 0, tx: 0, ty: 0 }, { x: 5, y: 5, width: 10, height: 10 })).toEqual({ x: 20, y: 30, width: 20, height: 20 });
    expect(paneRect({ scale: 2, x: 0, y: 0 }, 'old', { a: 2, b: 0, tx: 10, ty: 0 }, { x: 5, y: 5, width: 10, height: 10 })).toEqual({ x: 40, y: 20, width: 40, height: 40 });
  });
});
