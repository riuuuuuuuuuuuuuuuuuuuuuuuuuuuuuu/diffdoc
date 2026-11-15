// Screen tests for "every view jumps" (NAV-1, Stage 8 Part G, plan decision 10): Side by Side,
// Redline, Text View, Raw Changes, the SVG source and the picture views each jump to the current
// change, mark it, and keep it when the tab changes.
//
// The document and SVG results are the real engine's; the picture result is two area cards, as in
// PictureViews.test.tsx (jsdom has no canvas).
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { buildDocumentView, compareFiles, type ChangeCard, type DocumentModel, type FileDetails, type InputFile, type Raster } from '@diffdoc/engine';
import { Result, type PictureSources, type Shown } from './Result.tsx';

vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));
vi.mock('./svgPair.ts', () => ({
  drawSvgPair: async () => ({
    old: { width: 512, height: 384, data: new Uint8ClampedArray(512 * 384 * 4) },
    new: { width: 512, height: 384, data: new Uint8ClampedArray(512 * 384 * 4) },
    areas: [],
    note: 'These look identical.',
  }),
}));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
class FakeImageData { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} }
(globalThis as { ImageData?: unknown }).ImageData = FakeImageData;
HTMLCanvasElement.prototype.getContext = (() => ({ putImageData: () => {} })) as unknown as typeof HTMLCanvasElement.prototype.getContext;

/** Every element the screen scrolled into sight, in order: what "jumps to" means here. */
const scrolled: Element[] = [];
Element.prototype.scrollIntoView = function (this: Element) { scrolled.push(this); };
beforeEach(() => {
  scrolled.length = 0;
  URL.createObjectURL = () => 'blob:1';
  URL.revokeObjectURL = () => {};
});
afterEach(cleanup);

const file = (dir: string, side: string, ext: string): InputFile => ({ name: `${side}.${ext}`, bytes: new Uint8Array(readFileSync(`../../answer-key/pairs/${dir}/${side}.${ext}`)) });
let text07: Promise<Shown> | undefined;
const loadText07 = () => (text07 ??= (async () => {
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(file('text-07-hundred-changes', 'old', 'txt'), file('text-07-hundred-changes', 'new', 'txt'), {}, { onDocuments: (a, b) => { docs = [a, b]; } });
  if (outcome.kind !== 'result') throw new Error('expected a result');
  return { ...outcome, view: buildDocumentView(docs![0], docs![1], outcome.changes, {}) };
})());

const tab = (id: string) => fireEvent.click(document.querySelector(`#tab-${id}`)!);
const stepper = () => document.querySelector('.stepper__where')?.textContent;
const key = (k: string) => fireEvent.keyDown(document.body, { key: k });

/** The element a view marks as the current change, and that it scrolled into sight. */
const marked: Record<string, () => Element[]> = {
  side: () => Array.from(document.querySelectorAll('.sbs .para--current')),
  redline: () => Array.from(document.querySelectorAll('.redline .para--current')),
  text: () => Array.from(document.querySelectorAll('.text-view .para--current')),
  raw: () => Array.from(document.querySelectorAll('.raw__row--current')),
};

describe('every document view jumps to the current change and keeps it (decision 10)', () => {
  // The comparison on its own, so the tests below only draw and jump (none of them runs long under load).
  it('text-07: the real engine compares the 100 changes', async () => {
    expect((await loadText07()).changes).toHaveLength(100);
  });

  it.each(['side', 'redline', 'text', 'raw'])('text-07, %s: a card jumps to its change, marks it and scrolls it into sight', async (view) => {
    const shown = await loadText07();
    render(<Result shown={shown} onBack={() => {}} />);
    tab(view);
    // Changes spread over the file: the start, the middle and the end (the browser check walks all 100).
    for (const k of [0, 1, 50, 98, 99]) {
      fireEvent.click(document.querySelector(`.changes__list [data-change="${k}"]`)!);
      const here = marked[view]!();
      expect(here.length, `${view}: change ${k} is marked`).toBeGreaterThan(0);
      // The one scrolled into sight last in the view is one of the marked ones.
      const last = scrolled.filter((e) => e.closest('#view-panel')).at(-1);
      expect(here, `${view}: change ${k} was scrolled into sight`).toContain(last);
      if (view === 'raw') expect((here[0] as HTMLElement).dataset.raw).toBe(String(k));
    }
  });

  it('text-07: the current change stays across Side by Side, Redline, Text View and Raw Changes, and each one jumps to it', async () => {
    const shown = await loadText07();
    render(<Result shown={shown} onBack={() => {}} />);
    fireEvent.click(document.querySelector('.changes__list [data-change="43"]')!);
    key('n');
    expect(stepper()).toBe('Change 45 of 100');
    for (const view of ['redline', 'text', 'raw', 'side']) {
      scrolled.length = 0;
      tab(view);
      expect(stepper(), view).toBe('Change 45 of 100');
      const here = marked[view]!();
      expect(here.length, view).toBeGreaterThan(0);
      expect(here, `${view}: the tab change scrolled the current change into sight`).toContain(scrolled.filter((e) => e.closest('#view-panel')).at(-1));
    }
  });
});

describe('the SVG source view jumps to the current change and keeps it (decision 10)', () => {
  it('svg-08: each card opens Source and marks its line; the picture tabs keep the current change', async () => {
    const outcome = await compareFiles(file('svg-08-moved-and-changed', 'old', 'svg'), file('svg-08-moved-and-changed', 'new', 'svg'));
    if (outcome.kind !== 'result') throw new Error('expected a result');
    render(<Result shown={outcome} onBack={() => {}} />);
    expect(outcome.changes.length).toBeGreaterThan(0);
    for (let k = 0; k < outcome.changes.length; k++) {
      key('n');
      const lines = Array.from(document.querySelectorAll('.svg-source__line--current'));
      expect(lines.length, `card ${k} marks its line`).toBeGreaterThan(0);
      const last = scrolled.filter((e) => e.closest('#view-panel')).at(-1)!;
      expect(lines.some((l) => last.contains(l)), `card ${k} scrolled its row into sight`).toBe(true);
    }
    const at = stepper();
    for (const view of ['side', 'overlay', 'slider', 'fade', 'flicker', 'source']) {
      tab(view);
      expect(stepper(), view).toBe(at);
    }
    expect(document.querySelectorAll('.svg-source__line--current').length).toBeGreaterThan(0);
  });
});

describe('the picture views jump to the current change and keep it (decision 10)', () => {
  const details = (name: string): FileDetails => ({ name, sizeBytes: 48_000, format: 'png', dimensions: { width: 800, height: 600 } });
  const PAIR: PictureSources = {
    old: { name: 'old.png', size: { width: 800, height: 600 }, url: 'blob:old' },
    new: { name: 'new.png', size: { width: 800, height: 600 }, url: 'blob:new' },
  };
  const crop: Raster = { width: 4, height: 4, data: new Uint8ClampedArray(64) };
  const shown: Shown = {
    kind: 'result',
    changes: [1, 2, 3].map((area) => ({
      type: 'Modified', label: 'Area changed', contentType: 'Image', significance: 'Major', location: { kind: 'area', area, position: 'centre' },
      detail: { box: { x: 100 * area, y: 100, width: 80, height: 60 }, crops: { old: crop, new: crop } },
    } as ChangeCard)),
    fileDetails: { old: details('old.png'), new: details('new.png') },
    notices: [],
  };

  it('each of the five views marks the current change\'s box, and a tab change keeps it', () => {
    render(<Result shown={shown} onBack={() => {}} pictures={PAIR} />);
    for (const view of ['side', 'overlay', 'slider', 'fade', 'flicker']) {
      tab(view);
      for (let k = 0; k < 3; k++) {
        fireEvent.click(document.querySelector(`.changes__list [data-change="${k}"]`)!);
        expect(stepper(), view).toBe(`Change ${k + 1} of 3`);
        const boxes = Array.from(document.querySelectorAll('#view-panel .pic-box--current'));
        expect(boxes.length, `${view}: area ${k + 1} is marked`).toBeGreaterThan(0);
      }
    }
    // Change 3 stays current through every tab, and its box stays marked.
    for (const view of ['side', 'overlay', 'slider', 'fade', 'flicker']) {
      tab(view);
      expect(stepper()).toBe('Change 3 of 3');
      expect(document.querySelectorAll('#view-panel .pic-box--current').length, view).toBeGreaterThan(0);
    }
  });
});

describe('on one column (a phone), a jump keeps the page on the change (decision 178)', () => {
  it('text-07: the view scrolls to the change; the list scrolls inside its own box and never moves the page', async () => {
    const shown = await loadText07();
    const wide = window.matchMedia;
    window.matchMedia = ((query: string) => ({ matches: query.includes('max-width: 1023px'), media: query })) as unknown as typeof window.matchMedia;
    try {
      render(<Result shown={shown} onBack={() => {}} />);
      for (const view of ['side', 'redline', 'text', 'raw']) {
        tab(view);
        for (const k of [0, 50, 99]) {
          scrolled.length = 0;
          fireEvent.click(document.querySelector(`.changes__list [data-change="${k}"]`)!);
          // Only the change in the view was scrolled into sight; nothing in the list (that would move the page up to it).
          expect(scrolled.length, `${view}, change ${k}`).toBeGreaterThan(0);
          expect(scrolled.every((e) => e.closest('#view-panel')), `${view}, change ${k}: nothing but the view was scrolled into sight`).toBe(true);
          expect(marked[view]!()).toContain(scrolled.at(-1));
        }
      }
    } finally {
      window.matchMedia = wide;
    }
  });
});
