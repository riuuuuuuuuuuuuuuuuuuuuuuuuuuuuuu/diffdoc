// Screen tests for the picture views of Stage 5 Part F2: the tab row, the one view shared by every tab, and each of
// the five single-picture views. jsdom has no layout and no canvas, so what is checked is what the page is given:
// the matrices, the layer styles, the controls and the timers.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { formatSize, type ChangeCard, type FileDetails, type Raster } from '@diffdoc/engine';
import { Result, type PictureSources, type Shown } from './Result.tsx';
import { FLICKER_INTERVAL_MS, FLICKER_MIN_INTERVAL_MS, PictureViewer, type PictureBox, type PictureMode, type PictureSource } from './PictureView.tsx';

vi.mock('./comparer.ts', () => ({ formatSize }));
// The map the Difference view makes needs a canvas: stand in with a known one (two pixels, bytes 0 and 100).
vi.mock('./pictureDifference.ts', async (original) => ({
  ...(await original<typeof import('./pictureDifference.ts')>()),
  computeDifference: async () => ({ map: Uint8Array.from([0, 100]), width: 2, height: 1 }),
}));

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
Element.prototype.scrollIntoView ??= () => {};

/** What each canvas was drawn with, in order: the raster's pixels go through putImageData. */
const drawn: Uint8ClampedArray[] = [];
class FakeImageData { constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {} }
(globalThis as { ImageData?: unknown }).ImageData = FakeImageData;
HTMLCanvasElement.prototype.getContext = (() => ({ putImageData: (image: FakeImageData) => { drawn.push(image.data); } })) as unknown as typeof HTMLCanvasElement.prototype.getContext;

let reduced = false;
beforeEach(() => {
  drawn.length = 0;
  reduced = false;
  window.matchMedia = ((query: string) => ({ matches: reduced && query.includes('prefers-reduced-motion'), media: query })) as unknown as typeof window.matchMedia;
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

const details = (name: string): FileDetails => ({ name, sizeBytes: 48_000, format: 'png', dimensions: { width: 800, height: 600 } });
// One pair of sources for the whole file: the page's owner makes them once per result and keeps them.
const PAIR: PictureSources = {
  old: { name: 'old.png', size: { width: 800, height: 600 }, url: 'blob:old' },
  new: { name: 'new.png', size: { width: 800, height: 600 }, url: 'blob:new' },
};
const urls = () => PAIR;
const upright = (name: string): PictureSource => ({ name, size: { width: 8, height: 6 }, raster: { width: 8, height: 6, data: new Uint8ClampedArray(8 * 6 * 4).fill(9) } as Raster });

function shown(): Shown {
  const crop: Raster = { width: 4, height: 4, data: new Uint8ClampedArray(64) };
  const changes: ChangeCard[] = [1, 2].map((area) => ({
    type: 'Modified', label: 'Area changed', contentType: 'Image', significance: 'Major', location: { kind: 'area', area, position: 'centre' },
    detail: { box: { x: 100 * area, y: 100, width: 80, height: 60 }, crops: { old: crop, new: crop } },
  } as ChangeCard));
  return { kind: 'result', changes, fileDetails: { old: details('old.png'), new: details('new.png') }, notices: [] };
}

const move = { a: 1, b: 0, tx: 0, ty: 0 };
const box: PictureBox = { id: 0, number: 1, type: 'Modified', side: 'new', box: { x: 100, y: 100, width: 80, height: 60 } };
const viewer = (mode: PictureMode, extra: Partial<Parameters<typeof PictureViewer>[0]> = {}) => (
  <PictureViewer old={urls().old} current={urls().new} move={move} boxes={[box]} details={{ old: details('old.png'), new: details('new.png') }} selected={undefined} mode={mode} {...extra} />
);
const layer = (c: HTMLElement, id: string) => c.querySelector<HTMLElement>(`[data-layer="${id}"]`)!;
const matrixOf = (c: HTMLElement, id: string) => layer(c, id).querySelector<HTMLElement>('.pv__stage')!.style.transform;
const zoom = (c: HTMLElement) => c.querySelector('.pv__zoom')!.textContent;
const names = () => screen.getAllByRole('tab').map((t) => t.textContent?.trim());

describe('the tab row of a picture result (VIEW-5 to VIEW-10, VIEW-14)', () => {
  it('offers the six views and no Redline; a document keeps Side by Side and Redline', () => {
    render(<Result shown={shown()} onBack={() => {}} pictures={urls()} />);
    expect(names()).toEqual(['Side by Side', 'Overlay', 'Slider', 'Fade', 'Flicker', 'Difference']);
    expect(screen.queryByRole('tab', { name: 'Redline' })).toBeNull();
  });

  it('every tab can be reached with the keyboard, and each opens its view', () => {
    const { container } = render(<Result shown={shown()} onBack={() => {}} pictures={urls()} />);
    const selected = () => screen.getByRole('tab', { selected: true });
    const seen: string[] = [];
    for (let k = 0; k < 5; k++) {
      fireEvent.keyDown(selected(), { key: 'ArrowRight' });
      seen.push(selected().textContent!.trim());
    }
    expect(seen).toEqual(['Overlay', 'Slider', 'Fade', 'Flicker', 'Difference']);
    fireEvent.keyDown(selected(), { key: 'ArrowRight' });
    expect(selected().textContent?.trim()).toBe('Side by Side'); // wraps round
    fireEvent.keyDown(selected(), { key: 'End' });
    expect(screen.getByRole('tab', { selected: true }).textContent?.trim()).toBe('Difference');
    expect(container.querySelector('[role=tabpanel]')).not.toBeNull();
  });

  it('a pair with nothing changed opens every view too', () => {
    const none: Shown = { ...shown(), changes: [], notices: [] };
    render(<Result shown={none} onBack={() => {}} pictures={urls()} />);
    expect(names()).toHaveLength(6);
  });

  it('on a 390 px phone the row wraps to two rows of three, every tab at least 44 px tall, with no page scroll (styles)', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\.tabs--pictures\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/\.tabs--pictures \.tab\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/@media \(min-width: 1280px\)\s*\{\s*\.tabs--pictures\s*\{[^}]*repeat\(6/);
  });
});

describe('one view for every tab (VIEW-12, decisions 118 and 119)', () => {
  it('zoom, pan and the selected change survive a switch of tab, and nothing pans or zooms by itself', () => {
    const { container } = render(<Result shown={shown()} onBack={() => {}} pictures={urls()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.keyDown(container.querySelector('.pv__pane')!, { key: 'ArrowLeft' });
    fireEvent.click(screen.getAllByRole('button', { name: /Area changed/ })[0]!);
    const percent = zoom(container), matrix = container.querySelectorAll<HTMLElement>('.pv__stage')[1]!.style.transform;
    expect(screen.getByRole('button', { name: 'Reset to fit' }).hasAttribute('disabled')).toBe(false);

    for (const name of ['Overlay', 'Slider', 'Fade', 'Flicker', 'Difference', 'Side by Side']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(zoom(container)).toBe(percent);
      expect(screen.getByRole('button', { name: 'Reset to fit' }).hasAttribute('disabled')).toBe(false);
      expect(container.querySelector('.pic-box--current')).not.toBeNull(); // the selected change is still drawn thick
      const stage = name === 'Side by Side' ? container.querySelectorAll<HTMLElement>('.pv__stage')[1]! : layer(container, name === 'Difference' ? 'boxes' : 'new').querySelector<HTMLElement>('.pv__stage')!;
      expect(stage.style.transform).toBe(matrix);
    }
  });

  it('a pan or zoom made in one view is there in the next', () => {
    const { container, rerender } = render(viewer('overlay'));
    fireEvent.wheel(container.querySelector('.pv__pane')!, { deltaY: -300 });
    fireEvent.keyDown(container.querySelector('.pv__pane')!, { key: 'ArrowDown' });
    const [before, percent] = [matrixOf(container, 'new'), zoom(container)];
    rerender(viewer('fade'));
    expect(matrixOf(container, 'new')).toBe(before);
    expect(zoom(container)).toBe(percent);
  });

  it('the old and new layers of a single-picture view share one matrix when nothing is moved; the move lines the old one up', () => {
    const { container } = render(viewer('overlay'));
    expect(matrixOf(container, 'old')).toBe(matrixOf(container, 'new'));
    cleanup();
    const shifted = { a: 1, b: 0, tx: 20, ty: 0 };
    const { container: c2 } = render(viewer('overlay', { move: shifted }));
    expect(matrixOf(c2, 'old')).not.toBe(matrixOf(c2, 'new'));
  });
});

describe('Overlay (VIEW-6)', () => {
  it('draws the new picture over the old one at a fixed 50% and offers no control', () => {
    const { container } = render(viewer('overlay'));
    expect(layer(container, 'new').style.opacity).toBe('0.5');
    expect(layer(container, 'old').style.opacity).toBe('');
    expect(container.querySelector('.pv__controls')).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
  });
});

describe('Slider (VIEW-7)', () => {
  const divider = () => screen.getByRole('slider', { name: /Divider/ });
  const clip = (c: HTMLElement) => layer(c, 'new').style.clipPath;

  it('starts at 50%, with an accessible name, and the new picture on the right of it', () => {
    const { container } = render(viewer('slider'));
    expect(divider().getAttribute('aria-valuenow')).toBe('50');
    expect(divider().getAttribute('aria-valuemin')).toBe('0');
    expect(divider().getAttribute('aria-valuemax')).toBe('100');
    expect(divider().getAttribute('aria-label')).toMatch(/old picture on the left and the new picture on the right/);
    expect(clip(container)).toBe('inset(0 0 0 50%)');
  });

  it('moves with the left and right arrow keys, stays in 0 to 100, and does not pan the picture', () => {
    const { container } = render(viewer('slider'));
    const matrix = matrixOf(container, 'new');
    fireEvent.keyDown(divider(), { key: 'ArrowRight' });
    expect(divider().getAttribute('aria-valuenow')).toBe('51');
    fireEvent.keyDown(divider(), { key: 'ArrowLeft' });
    fireEvent.keyDown(divider(), { key: 'ArrowLeft' });
    expect(divider().getAttribute('aria-valuenow')).toBe('49');
    fireEvent.keyDown(divider(), { key: 'ArrowLeft', shiftKey: true });
    expect(divider().getAttribute('aria-valuenow')).toBe('39');
    fireEvent.keyDown(divider(), { key: 'Home' });
    expect(divider().getAttribute('aria-valuenow')).toBe('0');
    fireEvent.keyDown(divider(), { key: 'ArrowLeft' });
    expect(divider().getAttribute('aria-valuenow')).toBe('0');
    fireEvent.keyDown(divider(), { key: 'End' });
    fireEvent.keyDown(divider(), { key: 'ArrowRight', shiftKey: true });
    expect(divider().getAttribute('aria-valuenow')).toBe('100');
    expect(clip(container)).toBe('inset(0 0 0 100%)');
    expect(matrixOf(container, 'new')).toBe(matrix);
  });

  it('follows a drag, clamped to the pane, and a drag does not pan the picture', () => {
    const { container } = render(viewer('slider'));
    const pane = container.querySelector('.pv__pane')!;
    pane.getBoundingClientRect = () => ({ left: 100, top: 0, width: 400, height: 300, right: 500, bottom: 300, x: 100, y: 0, toJSON: () => ({}) });
    const matrix = matrixOf(container, 'new');
    fireEvent.pointerDown(divider(), { clientX: 300, pointerId: 1 });
    fireEvent.pointerMove(divider(), { clientX: 200, pointerId: 1 });
    expect(divider().getAttribute('aria-valuenow')).toBe('25');
    fireEvent.pointerMove(divider(), { clientX: 900, pointerId: 1 });
    expect(divider().getAttribute('aria-valuenow')).toBe('100');
    fireEvent.pointerMove(divider(), { clientX: -50, pointerId: 1 });
    expect(divider().getAttribute('aria-valuenow')).toBe('0');
    fireEvent.pointerUp(divider(), { pointerId: 1 });
    fireEvent.pointerMove(divider(), { clientX: 300, pointerId: 1 });
    expect(divider().getAttribute('aria-valuenow')).toBe('0'); // released: a move alone does nothing
    expect(matrixOf(container, 'new')).toBe(matrix);
  });

  it('never moves by itself: it stays where it was put when the tab is left and opened again', () => {
    const { container, rerender } = render(viewer('slider'));
    fireEvent.keyDown(divider(), { key: 'Home' });
    fireEvent.keyDown(divider(), { key: 'ArrowRight', shiftKey: true });
    rerender(viewer('overlay'));
    rerender(viewer('slider'));
    expect(divider().getAttribute('aria-valuenow')).toBe('10');
    expect(clip(container)).toBe('inset(0 0 0 10%)');
  });
});

describe('Fade (VIEW-8)', () => {
  const range = () => screen.getByRole('slider', { name: 'Fade from old to new' }) as HTMLInputElement;

  it('is one labelled range starting at 50%', () => {
    const { container } = render(viewer('fade'));
    expect(range().value).toBe('50');
    expect(range().min).toBe('0');
    expect(range().max).toBe('100');
    expect(layer(container, 'new').style.opacity).toBe('0.5');
    expect(container.querySelector('.pv__controls-value')!.textContent).toBe('50% new');
  });

  it('keeps a 44 px touch height, and its focus ring is drawn on a ring that hugs the range (styles)', () => {
    render(viewer('fade'));
    const ring = range().nextElementSibling!;
    expect(ring.className).toBe('pv__range__ring');
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\.pv__range input\[type='range'\]\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.pv__range__ring\s*\{[^}]*inset:\s*12px 0/); // 44 - 2 x 12 = a 20 px ring
    expect(css).toMatch(/input\[type='range'\]:focus-visible \+ \.pv__range__ring\s*\{[^}]*box-shadow:\s*var\(--focus\)/);
  });

  it('0% shows only the old picture and 100% only the new one', () => {
    const { container } = render(viewer('fade'));
    fireEvent.change(range(), { target: { value: '0' } });
    expect(layer(container, 'new').style.opacity).toBe('0');
    expect(layer(container, 'old').style.visibility).toBe('');
    expect(range().getAttribute('aria-valuetext')).toBe('Old picture only');
    fireEvent.change(range(), { target: { value: '100' } });
    expect(layer(container, 'new').style.opacity).toBe('1');
    expect(layer(container, 'old').style.visibility).toBe('hidden'); // "new only" even where the new picture is transparent
    expect(range().getAttribute('aria-valuetext')).toBe('New picture only');
  });
});

describe('Flicker (VIEW-9)', () => {
  const showing = (c: HTMLElement) => (layer(c, 'old').style.visibility === 'hidden' ? 'new' : 'old');

  it('swaps once a second by default, never more than twice a second, and shows only one picture at a time', () => {
    vi.useFakeTimers();
    expect(FLICKER_INTERVAL_MS).toBeGreaterThanOrEqual(FLICKER_MIN_INTERVAL_MS);
    expect(1000 / FLICKER_MIN_INTERVAL_MS).toBeLessThanOrEqual(2);
    const { container } = render(viewer('flicker'));
    expect(showing(container)).toBe('old');
    const swaps: string[] = [];
    for (let ms = 0; ms < 10_000; ms += 50) {
      const before = showing(container);
      act(() => { vi.advanceTimersByTime(50); });
      const now = showing(container);
      if (now !== before) swaps.push(now);
      expect(layer(container, 'old').style.visibility).not.toBe(layer(container, 'new').style.visibility);
    }
    expect(swaps).toHaveLength(10); // one change a second
    expect(swaps.length).toBeLessThanOrEqual(2 * 10); // the cap: two changes a second
  });

  it('has a visible Pause and Play button; paused it stays on one picture, and Play goes on at the same rate', () => {
    vi.useFakeTimers();
    const { container } = render(viewer('flicker'));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(showing(container)).toBe('new');
    fireEvent.click(screen.getByRole('button', { name: /Pause/ }));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(showing(container)).toBe('new');
    expect(vi.getTimerCount()).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: /Play/ }));
    act(() => { vi.advanceTimersByTime(999); });
    expect(showing(container)).toBe('new');
    act(() => { vi.advanceTimersByTime(1); });
    expect(showing(container)).toBe('old');
  });

  it('starts paused when the system asks for reduced motion', () => {
    vi.useFakeTimers();
    reduced = true;
    const { container } = render(viewer('flicker'));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(showing(container)).toBe('old');
    expect(screen.getByRole('button', { name: /Play/ })).toBeTruthy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops when the user leaves the tab, and starts again from the old picture on return', () => {
    vi.useFakeTimers();
    const { container, rerender, unmount } = render(viewer('flicker'));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(vi.getTimerCount()).toBe(1);
    rerender(viewer('overlay'));
    expect(vi.getTimerCount()).toBe(0);
    rerender(viewer('flicker'));
    expect(showing(container)).toBe('old');
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('only toggles visibility: the same picture elements stay, and no canvas is drawn again', () => {
    vi.useFakeTimers();
    const { container } = render(viewer('flicker'));
    const images = [...container.querySelectorAll('img')], sources = images.map((i) => i.getAttribute('src'));
    act(() => { vi.advanceTimersByTime(5000); });
    expect([...container.querySelectorAll('img')]).toEqual(images);
    expect([...container.querySelectorAll('img')].map((i) => i.getAttribute('src'))).toEqual(sources);
    cleanup();

    // Pictures drawn from upright pixels: swapping must not put the pixels in the canvas again.
    const { container: c2 } = render(viewer('flicker', { old: upright('old.png'), current: upright('new.png') }));
    const canvases = [...c2.querySelectorAll('canvas')], drawnBefore = drawn.length;
    expect(drawnBefore).toBeGreaterThan(0);
    act(() => { vi.advanceTimersByTime(5000); });
    expect([...c2.querySelectorAll('canvas')]).toEqual(canvases);
    expect(drawn.length).toBe(drawnBefore);
  });
});

describe('Difference (VIEW-10)', () => {
  const pixels = () => drawn.at(-1)!;
  const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

  it('draws the map as a grey picture and says it is working while it is made', async () => {
    const { container } = render(viewer('difference'));
    expect(screen.getByRole('status').textContent).toMatch(/Working out the difference/);
    await settle();
    expect(screen.queryByRole('status')).toBeNull();
    // Bytes 0 and 100 at the default cut-off (byte 31): the first is black, the second is its own brightness.
    expect([...pixels()]).toEqual([0, 0, 0, 255, 100, 100, 100, 255]);
    expect(layer(container, 'old').style.visibility).toBe('hidden');
    expect(layer(container, 'new').style.visibility).toBe('hidden');
    expect(container.querySelector('[data-layer="difference"] canvas')).not.toBeNull();
  });

  it('obeys the sensitivity: a difference under the cut-off is drawn black, and the map is not made again', async () => {
    const { rerender } = render(viewer('difference', { cutoff: 0.1235 }));
    await settle();
    expect(pixels()[4]).toBe(100);
    rerender(viewer('difference', { cutoff: 0.5 })); // byte 128: the 100 is under it
    await settle();
    expect([...pixels()]).toEqual([0, 0, 0, 255, 0, 0, 0, 255]);
    rerender(viewer('difference', { cutoff: 0.05 })); // byte 13
    await settle();
    expect(pixels()[4]).toBe(100);
  });

  it('keeps its size when the sensitivity changes: the canvas is never left 0 x 0', async () => {
    const { container, rerender } = render(viewer('difference', { cutoff: 0.1235 }));
    await settle();
    const canvas = () => container.querySelector<HTMLCanvasElement>('[data-layer="difference"] canvas')!;
    expect([canvas().width, canvas().height]).toEqual([2, 1]);
    for (const cutoff of [0.5, 0.05, 0.3, 0.1235]) {
      rerender(viewer('difference', { cutoff }));
      await settle();
      expect([canvas().width, canvas().height]).toEqual([2, 1]);
    }
  });

  describe('the note for pictures of different sizes (decision 128(a))', () => {
    const NOTE = 'The two files have different sizes, so some faint lines along edges may not be real changes.';
    const bigger: PictureSource = { name: 'new.png', size: { width: 1600, height: 1200 }, url: 'blob:new' };

    it('says so above the picture, as a note a screen reader reads, and leaves the picture, the boxes and the controls in place', async () => {
      const plain = render(viewer('difference'));
      await settle();
      const height = plain.container.querySelector<HTMLElement>('.pv__panes')!.style.height;
      plain.unmount();
      const { container } = render(viewer('difference', { current: bigger }));
      await settle();
      const note = screen.getByRole('note');
      expect(note.textContent).toBe(NOTE);
      // Above the picture: the note comes before the panes, after the zoom bar, and is not inside the pane.
      const panes = container.querySelector('.pv__panes')!;
      expect(note.compareDocumentPosition(panes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(container.querySelector('.pv__bar')!.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(panes.contains(note)).toBe(false);
      // The picture, the boxes and the controls are all still there, and the pane keeps its height.
      expect(container.querySelector('[data-layer="difference"] canvas')).not.toBeNull();
      expect(container.querySelectorAll('.pic-box')).toHaveLength(1);
      for (const name of ['Zoom out', 'Zoom in']) expect(screen.getByRole('button', { name })).not.toBeNull();
      expect(container.querySelector<HTMLElement>('.pv__panes')!.style.height).toBe(height);
    });

    it('is not shown when the two pictures have the same size', async () => {
      render(viewer('difference'));
      await settle();
      expect(screen.queryByRole('note')).toBeNull();
      expect(screen.queryByText(NOTE)).toBeNull();
    });

    it('is shown only in Difference, and for width or height alone', async () => {
      const { rerender } = render(viewer('overlay', { current: bigger }));
      expect(screen.queryByRole('note')).toBeNull();
      for (const size of [{ width: 800, height: 601 }, { width: 799, height: 600 }]) {
        rerender(viewer('difference', { current: { name: 'new.png', size, url: 'blob:new' } }));
        await settle();
        expect(screen.getByRole('note').textContent).toBe(NOTE);
      }
      rerender(viewer('side', { current: bigger }));
      expect(screen.queryByRole('note')).toBeNull();
    });
  });

  it('keeps the map when the tab is left, so it opens at once on return', async () => {
    const { rerender } = render(viewer('difference'));
    await settle();
    rerender(viewer('overlay'));
    rerender(viewer('difference'));
    expect(screen.queryByRole('status')).toBeNull();
  });
});
