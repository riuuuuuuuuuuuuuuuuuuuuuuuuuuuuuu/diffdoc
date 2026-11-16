// The progress and the Cancel of an export (Stage 9 Part F, plan decision 10): a slow export says
// how far it is, and the Cancel stops it, and a stopped export saves nothing.
//
// The canvas is stood in for (jsdom has none), so the pictures really are drawn and the progress
// really is counted. The HTML export's slow part is its pictures (export/htmlViews.ts), so the
// progress counts them; the PNG export's slow part is the same.
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { compareFiles, type InputFile } from '@diffdoc/engine';
import { useDecoder } from '../../../../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../../../../packages/engine/src/readers/raster/sharp-decoder.node.ts';
import { type Shown } from '../Result.tsx';
import { htmlViews } from './htmlViews.ts';
import { pngBlob } from './png.ts';
import { exportModel, type ExportInput } from './model.ts';

vi.mock('../comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));
// The save step: what would be downloaded is kept here instead.
const saved: { name: string; text: string }[] = [];
vi.mock('./save.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./save.ts')>();
  return { ...real, saveFile: (name: string, blob: Blob) => { void blob.text().then((text) => saved.push({ name, text })); } };
});

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};
useDecoder(sharpDecoder);

beforeAll(() => {
  // jsdom has no canvas: the drawing is stood in for, so a picture really is made.
  (window as unknown as { ImageData: unknown }).ImageData = class {
    constructor(public readonly data: Uint8ClampedArray, public readonly width: number, public readonly height: number) {}
  };
  HTMLCanvasElement.prototype.getContext = (() => ({
    putImageData: () => {},
    drawImage: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    beginPath: () => {},
    rect: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    fillText: () => {},
    measureText: (text: string) => ({ width: text.length * 6 }),
    save: () => {},
    restore: () => {},
    translate: () => {},
    scale: () => {},
    imageSmoothingQuality: 'high',
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,iVBORw0KGgo=';
});

afterEach(() => { saved.length = 0; });

const KEY = '../../answer-key/pairs';
const pair = (dir: string, ext: string): [InputFile, InputFile] => [
  { name: `old.${ext}`, bytes: new Uint8Array(readFileSync(`${KEY}/${dir}/old.${ext}`)) },
  { name: `new.${ext}`, bytes: new Uint8Array(readFileSync(`${KEY}/${dir}/new.${ext}`)) },
];

/** The real result of a pair of the answer key. */
async function shown(dir: string, ext: string): Promise<Shown> {
  const outcome = await compareFiles(...pair(dir, ext), {}, {});
  if (outcome.kind !== 'result') throw new Error(`expected a result, got a refusal: ${outcome.message}`);
  return outcome;
}

const inputOf = (result: Shown, order: readonly number[]): ExportInput => ({
  result,
  order,
  filters: { types: [], contents: [] },
  query: '',
  switches: { available: [], on: [], hidden: {} },
  exportedAt: new Date('2026-11-16T10:00:00Z'),
  comparedAt: new Date('2026-11-16T10:00:00Z'),
  zoneOffsetMinutes: 0,
});

describe('the HTML export says how far it is, and stops when it is cancelled (plan decision 10)', () => {
  it('counts its pictures', async () => {
    const result = await shown('img-02-several-areas-edited', 'png');
    const order = result.changes.map((_c, k) => k);
    const seen: { done: number; all: number }[] = [];
    const views = await htmlViews({ shown: result, order, onPicture: (done, all) => seen.push({ done, all }) });
    // The image pair's two pictures and the crops of the areas: every one of them is counted.
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.map((s) => s.done)).toEqual(seen.map((_s, k) => k + 1));
    expect(seen.every((s) => s.all === seen[0]!.all)).toBe(true);
  });

  it('draws no more pictures when it is cancelled', async () => {
    const result = await shown('img-02-several-areas-edited', 'png');
    const order = result.changes.map((_c, k) => k);
    const seen: number[] = [];
    let stop = false;
    await htmlViews({
      shown: result, order,
      onPicture: (done) => { seen.push(done); stop = true; },
      cancelled: () => stop,
    });
    // The first picture was drawn, and then the export was stopped: no more.
    expect(seen).toEqual([1]);
  });
});

describe('the PNG export makes no picture when it is cancelled (plan decision 10)', () => {
  it('gives nothing back', async () => {
    const result = await shown('img-02-several-areas-edited', 'png');
    const order = result.changes.map((_c, k) => k);
    const input = inputOf(result, order);
    const model = exportModel(input);
    const views = { pairs: [], key: [], rows: [], sources: [], total: model.changes.length };
    const blob = await pngBlob(model, input, views, { cancelled: () => true });
    expect(blob).toBeUndefined();
  });
});
