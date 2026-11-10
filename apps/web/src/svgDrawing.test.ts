// The page's SVG drawing (Stage 6 Part K1, SPEC decision 153): the pixels it gives,
// the message when the picture cannot be drawn, the time limit and the blob URL.
//
// jsdom has no canvas and loads no image, so the image and the canvas are stood in
// for here: the fake image loads, fails or never answers, and the fake canvas records
// what it was asked to do.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES, type ComparisonResult, type PictureDraw } from '@diffdoc/engine';
import { drawSvg, SvgDrawError, SVG_DRAW_TIMEOUT_MS } from './svgDrawing.ts';
import { svgResultWithPicture } from './svgPair.ts';

// The worker is not needed here: the picture is never compared in these tests.
vi.mock('./comparer.ts', () => ({
  comparer: { compareSvgPictures: async () => ({ kind: 'areas', areas: [], note: 'These look identical.' }) },
}));

/** How the fake image answers: it loads, it fails, or it never answers. */
let mode: 'load' | 'error' | 'hang' = 'load';

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  width = 0;
  height = 0;
  constructor() {
    if (mode === 'load') queueMicrotask(() => this.onload?.());
    if (mode === 'error') queueMicrotask(() => this.onerror?.());
  }
  set src(_value: string) { /* the mode decides when the image answers */ }
}

/** The blob URLs made and revoked, and the canvas the drawing asked for. */
function standIns() {
  const made: string[] = [];
  const revoked: string[] = [];
  URL.createObjectURL = () => { const url = `blob:${made.length + 1}`; made.push(url); return url; };
  URL.revokeObjectURL = (url: string) => { revoked.push(url); };
  const calls: string[] = [];
  let canvas: HTMLCanvasElement | undefined;
  const context = {
    fillStyle: '',
    fillRect: (...args: number[]) => { calls.push(`fill ${context.fillStyle} ${args.join(',')}`); },
    drawImage: (...args: unknown[]) => { calls.push(`drawImage ${args.slice(1).join(',')}`); },
    getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    canvas = this;
    return context as unknown as CanvasRenderingContext2D;
  });
  vi.stubGlobal('Image', FakeImage);
  return { made, revoked, calls, canvas: () => canvas };
}

const SIZE = { width: 512, height: 384 };
const TEXT = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="384"><rect width="512" height="384"/></svg>';

/** A source result with one change, as the comparison gives it. */
function sourceResult(): ComparisonResult {
  return {
    kind: 'result',
    changes: [{
      type: 'Modified', label: 'Element changed', contentType: 'SVG element', significance: 'Major',
      location: { kind: 'svgElement', path: [{ tag: 'g', id: 'logo' }, { tag: 'rect', id: 'badge' }] },
      oldValue: '#1e6fd9', newValue: '#d93a1e',
      detail: { changed: [{ kind: 'attribute', name: 'fill', oldValue: '#1e6fd9', newValue: '#d93a1e' }] },
    }],
    fileDetails: {
      old: { name: 'old.svg', sizeBytes: 100, format: 'svg' },
      new: { name: 'new.svg', sizeBytes: 100, format: 'svg' },
    },
    notices: [],
    pictureDraw: { old: TEXT, new: TEXT, size: SIZE, oldMapping: { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 }, newMapping: { scaleX: 1, scaleY: 1, offsetX: 0, offsetY: 0 } },
  };
}

afterEach(() => {
  mode = 'load';
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('drawSvg', () => {
  it('a drawing that works gives pixels of the right size, with white behind the transparent parts', async () => {
    mode = 'load';
    const { calls, canvas } = standIns();
    const picture = await drawSvg(TEXT, SIZE);
    expect(picture.width).toBe(512);
    expect(picture.height).toBe(384);
    expect(picture.data.length).toBe(512 * 384 * 4);
    expect(canvas()?.width).toBe(512);
    expect(canvas()?.height).toBe(384);
    // White is behind the transparent parts: the whole canvas is filled white first, and the
    // image is drawn over it at the size of the drawing.
    expect(calls).toEqual(['fill #ffffff 0,0,512,384', 'drawImage 0,0,512,384']);
  });

  it('the blob URL is revoked after the drawing', async () => {
    mode = 'load';
    const { made, revoked } = standIns();
    await drawSvg(TEXT, SIZE);
    expect(made).toEqual(['blob:1']);
    expect(revoked).toEqual(made);
  });

  it('the blob URL is revoked when the drawing fails too', async () => {
    mode = 'error';
    const { made, revoked } = standIns();
    await expect(drawSvg(TEXT, SIZE)).rejects.toThrow(SvgDrawError);
    expect(revoked).toEqual(made);
  });

  it('a drawing that takes longer than 10 s is given up', async () => {
    vi.useFakeTimers();
    mode = 'hang';
    const { revoked } = standIns();
    const pending = drawSvg(TEXT, SIZE);
    let settled = false;
    void pending.catch(() => { settled = true; });
    // A second before the limit the drawing is still going.
    await vi.advanceTimersByTimeAsync(SVG_DRAW_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).rejects.toThrow(SvgDrawError);
    expect(settled).toBe(true);
    expect(revoked).toHaveLength(1);
  });
});

describe('svgResultWithPicture', () => {
  it('a picture that cannot be drawn says so, and the source cards are still there', async () => {
    mode = 'error';
    standIns();
    const source = sourceResult();
    const result = await svgResultWithPicture(source);
    expect(result.pictureView?.failed).toBe(MESSAGES.svgNotDrawn);
    expect(result.pictureView?.areas).toEqual([]);
    // The source changes are the count, and the failed picture does not touch them.
    expect(result.changes).toEqual(source.changes);
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]?.label).toBe('Element changed');
  });

  it('a picture that is drawn gives the areas and the line, and the source cards are still there', async () => {
    mode = 'load';
    standIns();
    const source = sourceResult();
    const result = await svgResultWithPicture(source);
    expect(result.pictureView?.failed).toBeUndefined();
    expect(result.pictureView?.note).toBe('These look identical.');
    expect(result.changes).toEqual(source.changes);
  });
});
