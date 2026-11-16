// The HTML export's page pictures (Stage 9 Part C, plan decision 15): a page picture is at most
// 1,200 px on its longer side, and one file holds at most 50 page pairs with pictures (the first 50
// changed pages in list order). The pages left out keep their changes in the list, with their
// location, and the "Left out" block at the top of the file says how many are left without a
// picture.
//
// The result here is made for the test (60 changed pages); the pages are drawn by a stand-in for
// the worker's page drawing, at the size a page has at 150 dpi (A4: 1240 x 1754 px). The canvas is
// stood in for as well, so the test can see the size a picture is encoded at.
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MESSAGES, type ChangeCard, type Raster } from '@diffdoc/engine';
import { htmlViews, PAGE_PICTURE_CAP, pagePairsOf } from './export/htmlViews.ts';
import { exportModel, type ExportInput } from './export/model.ts';
import { renderHtml } from './export/html.ts';
import { PAGE_PICTURE_MAX } from './export/pictures.ts';
import { Result, type Shown } from './Result.tsx';

vi.mock('./comparer.ts', () => ({
  formatSize: (n: number) => `${n} B`,
  comparer: {
    drawPages: async () => ({ kind: 'drawn', old: pageRaster(), new: pageRaster() }),
  },
}));

const saved: { name: string; text: string }[] = [];
vi.mock('./export/save.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./export/save.ts')>();
  return { ...real, saveFile: (name: string, blob: Blob) => { void blob.text().then((text) => saved.push({ name, text })); } };
});

/** A page at 150 dpi (A4), as the worker's page drawing gives it. */
const pageRaster = (): Raster => ({ width: 1240, height: 1754, data: new Uint8ClampedArray(1240 * 1754 * 4) });

/** The sizes of the canvases the pictures are encoded at, in the order they were made. */
const encoded: { width: number; height: number }[] = [];

beforeAll(() => {
  // jsdom has no canvas: the drawing is stood in for, and the size a picture is encoded at is kept.
  (window as unknown as { ImageData: unknown }).ImageData = class {
    constructor(public readonly data: Uint8ClampedArray, public readonly width: number, public readonly height: number) {}
  };
  HTMLCanvasElement.prototype.getContext = (() => ({
    putImageData: () => {},
    drawImage: () => {},
    fillRect: () => {},
    imageSmoothingQuality: 'high',
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.toDataURL = function (this: HTMLCanvasElement) {
    encoded.push({ width: this.width, height: this.height });
    return 'data:image/png;base64,iVBORw0KGgo=';
  };
});

beforeEach(() => { encoded.length = 0; });

/** A result with `pages` changed pages, one "Page layout changed" card each (a PDF). */
function shownWith(pages: number): Shown {
  const changes: ChangeCard[] = Array.from({ length: pages }, (_, k) => ({
    type: 'Modified', label: 'Page layout changed', contentType: 'Page', significance: 'Major',
    location: { kind: 'page', page: k + 1 },
  }));
  const details = (name: string) => ({ name, sizeBytes: 1000, format: 'pdf' as const, pageCount: pages });
  return {
    kind: 'result',
    changes,
    fileDetails: { old: details('old.pdf'), new: details('new.pdf') },
    notices: [],
    pdfPages: { rows: Array.from({ length: pages }, (_, k) => ({ old: k + 1, new: k + 1 })), boxes: [] },
  } as unknown as Shown;
}

const inputOf = (shown: Shown, order: readonly number[]): ExportInput => ({
  result: shown,
  order,
  filters: { types: [], contents: [] },
  query: '',
  switches: { available: [], on: [], hidden: {} },
  exportedAt: new Date('2026-11-16T10:00:00Z'),
  comparedAt: new Date('2026-11-16T10:00:00Z'),
  zoneOffsetMinutes: 0,
});

const files = { old: new File([], 'old.pdf'), new: new File([], 'new.pdf') };

describe('the HTML export\'s page pictures (Stage 9 Part C, plan decision 15)', () => {
  it('a page picture is at most 1,200 px on its longer side', async () => {
    const shown = shownWith(3);
    const views = await htmlViews({ shown, order: [0, 1, 2], pdfFiles: files });
    expect(views.pictures).toHaveLength(3);
    // Every picture is encoded at its own size: the page at 150 dpi is 1240 x 1754 px.
    const pagePictures = encoded.filter((size) => size.width !== 1240 || size.height !== 1754);
    expect(pagePictures.length).toBe(6);
    for (const size of pagePictures) {
      expect(Math.max(size.width, size.height)).toBeLessThanOrEqual(PAGE_PICTURE_MAX);
      expect(Math.max(size.width, size.height)).toBe(PAGE_PICTURE_MAX);
    }
    expect(PAGE_PICTURE_MAX).toBe(1200);
  });

  it('one file holds at most 50 page pairs with pictures: the first 50 changed pages in list order', async () => {
    const shown = shownWith(60);
    const order = shown.changes.map((_, k) => k);
    const pairs = pagePairsOf(shown, order);
    expect(PAGE_PICTURE_CAP).toBe(50);
    expect(pairs.rows).toHaveLength(50);
    expect(pairs.rows).toEqual(Array.from({ length: 50 }, (_, k) => k));
    expect(pairs.leftOut).toBe(10);
    // The export draws those 50 and no more.
    const views = await htmlViews({ shown, order, pdfFiles: files });
    expect(views.pictures).toHaveLength(50);
    expect(views.pictures!.map((p) => p.title)).toEqual(Array.from({ length: 50 }, (_, k) => `Page ${k + 1}`));
  });

  it('the pages left out keep their changes in the list, and the "Left out" block says how many', async () => {
    const shown = shownWith(60);
    const order = shown.changes.map((_, k) => k);
    const views = await htmlViews({ shown, order, pdfFiles: files });
    expect(views.leftOut).toEqual([MESSAGES.leftOutPagePictures(50, 10)]);
    expect(views.leftOut).toEqual(['Page pictures are shown for the first 50 changed pages; the other 10 are listed without a picture.']);

    const input = inputOf(shown, order);
    const model = exportModel(input, views.leftOut ?? []);
    const doc = new DOMParser().parseFromString(renderHtml(model, input, views), 'text/html');
    // The block is at the top, before the list, and says the real count.
    const leftOut = doc.querySelector('.left-out')!;
    expect(Array.from(leftOut.querySelectorAll('li')).map((l) => l.textContent))
      .toEqual(['Page pictures are shown for the first 50 changed pages; the other 10 are listed without a picture.']);
    expect(leftOut.compareDocumentPosition(doc.querySelector('.changes')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Every change is still in the list, with its location.
    const cards = Array.from(doc.querySelectorAll('.changes__list [data-change]'));
    expect(cards).toHaveLength(60);
    expect(cards[59]!.querySelector('.change__where')!.textContent).toBe('Page 60');
    // The 50 pages with a picture are links to it; the 10 without one are not.
    expect(doc.querySelectorAll('a.change')).toHaveLength(50);
    for (const card of cards.slice(50)) expect(card.tagName).toBe('DIV');
  });

  it('a PDF with fewer than 50 changed pages says nothing about page pictures', async () => {
    const shown = shownWith(12);
    const order = shown.changes.map((_, k) => k);
    const views = await htmlViews({ shown, order, pdfFiles: files });
    expect(views.leftOut).toBeUndefined();
    const input = inputOf(shown, order);
    const model = exportModel(input, views.leftOut ?? []);
    const doc = new DOMParser().parseFromString(renderHtml(model, input, views), 'text/html');
    expect(Array.from(doc.querySelectorAll('.left-out li')).map((l) => l.textContent)).toEqual(['Every change is included.']);
  });

  it('the file the screen saves says it, at the top', async () => {
    const shown = shownWith(60);
    render(<Result shown={shown} pdfFiles={files} onBack={() => {}} />);
    fireEvent.click(document.querySelector('.export__button')!);
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-export="html"]')!);
    await waitFor(() => expect(saved).toHaveLength(1), { timeout: 10_000 });
    const doc = new DOMParser().parseFromString(saved[0]!.text, 'text/html');
    const leftOut = doc.querySelector('.left-out')!;
    expect(Array.from(leftOut.querySelectorAll('li')).map((l) => l.textContent))
      .toEqual(['Page pictures are shown for the first 50 changed pages; the other 10 are listed without a picture.']);
    expect(leftOut.compareDocumentPosition(doc.querySelector('.changes')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(doc.querySelectorAll('.changes__list [data-change]')).toHaveLength(60);
    cleanup();
  });
});
