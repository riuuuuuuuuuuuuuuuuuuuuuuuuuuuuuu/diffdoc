// Screen tests for the picture views of Stage 5 Part F2: the tab row, the one view shared by every tab, and each of
// the four single-picture views. jsdom has no layout and no canvas, so what is checked is what the page is given:
// the matrices, the layer styles, the controls and the timers.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { formatSize, type ChangeCard, type FileDetails, type Raster } from '@diffdoc/engine';
import { Result, type PictureSources, type Shown } from './Result.tsx';
import { FLICKER_INTERVAL_MS, FLICKER_MIN_INTERVAL_MS, PictureViewer, type PictureBox, type PictureMode, type PictureSource } from './PictureView.tsx';

vi.mock('./comparer.ts', () => ({ formatSize }));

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

describe('the tab row of a picture result (VIEW-5 to VIEW-9, VIEW-14)', () => {
  it('offers the five views, no Difference and no Redline; a document keeps Side by Side and Redline', () => {
    render(<Result shown={shown()} onBack={() => {}} pictures={urls()} />);
    expect(names()).toEqual(['Side by Side', 'Overlay', 'Slider', 'Fade', 'Flicker']);
    expect(screen.queryByRole('tab', { name: 'Redline' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Difference' })).toBeNull();
  });

  it('every tab can be reached with the keyboard, and each opens its view', () => {
    const { container } = render(<Result shown={shown()} onBack={() => {}} pictures={urls()} />);
    const selected = () => screen.getByRole('tab', { selected: true });
    const seen: string[] = [];
    for (let k = 0; k < 4; k++) {
      fireEvent.keyDown(selected(), { key: 'ArrowRight' });
      seen.push(selected().textContent!.trim());
    }
    expect(seen).toEqual(['Overlay', 'Slider', 'Fade', 'Flicker']);
    fireEvent.keyDown(selected(), { key: 'ArrowRight' });
    expect(selected().textContent?.trim()).toBe('Side by Side'); // wraps round
    fireEvent.keyDown(selected(), { key: 'End' });
    expect(screen.getByRole('tab', { selected: true }).textContent?.trim()).toBe('Flicker');
    expect(container.querySelector('[role=tabpanel]')).not.toBeNull();
  });

  it('a pair with nothing changed opens every view too', () => {
    const none: Shown = { ...shown(), changes: [], notices: [] };
    render(<Result shown={none} onBack={() => {}} pictures={urls()} />);
    expect(names()).toHaveLength(5);
  });

  it('on a 390 px phone the row wraps to two rows (three, then two), every tab at least 44 px tall, with no page scroll (styles)', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\.tabs--pictures\s*\{[^}]*grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/\.tabs--pictures \.tab\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/@media \(min-width: 1280px\)\s*\{\s*\.tabs--pictures\s*\{[^}]*repeat\(5/);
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

    for (const name of ['Overlay', 'Slider', 'Fade', 'Flicker', 'Side by Side']) {
      fireEvent.click(screen.getByRole('tab', { name }));
      expect(zoom(container)).toBe(percent);
      expect(screen.getByRole('button', { name: 'Reset to fit' }).hasAttribute('disabled')).toBe(false);
      expect(container.querySelector('.pic-box--current')).not.toBeNull(); // the selected change is still drawn thick
      const stage = name === 'Side by Side' ? container.querySelectorAll<HTMLElement>('.pv__stage')[1]! : layer(container, 'new').querySelector<HTMLElement>('.pv__stage')!;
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

describe('a drag in a picture pane (Stage 11 Part E, SPEC decision 200)', () => {
  const pane = (c: HTMLElement) => c.querySelector('.pv__pane')!;

  it('starts no text selection: the default of the pointer down is prevented, and the pane is focused by hand', () => {
    const { container } = render(viewer('overlay'));
    const el = pane(container);
    const down = new Event('pointerdown', { bubbles: true, cancelable: true });
    el.dispatchEvent(down);
    // The default is what starts the selection in WebKit, so it must be prevented.
    expect(down.defaultPrevented).toBe(true);
    // The pane takes the focus, because the default that would do it is prevented too.
    expect(document.activeElement).toBe(el);
  });

  it('says no to the long-press callout on the pane and on the pictures in it (styles)', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\.pv__pane\s*\{[^}]*-webkit-touch-callout:\s*none/);
    expect(css).toMatch(/\.pv__stage img, \.pv__stage canvas\s*\{[^}]*-webkit-touch-callout:\s*none/);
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

/**
 * The symbol of a change in a picture (Stage 11 Part F, SPEC decision 201): the type of a change is
 * never told by colour alone. The symbol is drawn inside the box, in the type's own colours, and it
 * never covers more of the picture than the box already marks.
 */
describe('the symbol inside a change box (Stage 11 Part F, decision 201)', () => {
  const three: PictureBox[] = [
    { id: 0, number: 1, type: 'Added', side: 'new', box: { x: 100, y: 100, width: 80, height: 60 } },
    { id: 1, number: 2, type: 'Removed', side: 'old', box: { x: 200, y: 100, width: 80, height: 60 } },
    { id: 2, number: 3, type: 'Modified', side: 'new', box: { x: 300, y: 100, width: 80, height: 60 } },
  ];
  const threeBoxes = (selected?: number) => (
    <PictureViewer old={urls().old} current={urls().new} move={move} boxes={three} details={{ old: details('old.png'), new: details('new.png') }}
      selected={selected} mode="side" />
  );

  it('every change box carries the symbol of its type', () => {
    const { container } = render(threeBoxes());
    const marks = Array.from(container.querySelectorAll('.pic-box')).map((box) => [
      box.className.match(/pic-box--(\w+)/)?.[1],
      box.querySelector('.pic-box__symbol')?.textContent,
    ]);
    // The old pane is drawn first, so the removed area comes before the two of the new picture.
    expect(marks).toEqual([['removed', '−'], ['added', '+'], ['modified', '~']]);
  });

  it('the symbol is inside the box and never bigger than it', () => {
    const { container } = render(threeBoxes());
    // The pane is 400 x 300 in jsdom and the picture is 800 x 600, so the fit is a half scale.
    for (const box of container.querySelectorAll<HTMLElement>('.pic-box')) {
      const symbol = box.querySelector<HTMLElement>('.pic-box__symbol')!;
      const size = Number(/([\d.]+)px/.exec(symbol.style.getPropertyValue('--symbol'))![1]);
      const side = Math.min(parseFloat(box.style.width), parseFloat(box.style.height)) * 0.5;
      expect(size).toBeLessThanOrEqual(14);
      expect(size).toBeLessThanOrEqual(side);
      // The badge sits at the box's own top left corner, so it is inside the box (styles).
      const css = readFileSync('src/styles.css', 'utf8');
      expect(css).toMatch(/\.pic-box__symbol\s*\{[^}]*left:\s*0[^}]*top:\s*0/);
    }
  });

  it('the selected change\'s place on the other side (the ghost) is not a change of its own, so it has no symbol', () => {
    const { container } = render(threeBoxes(0));
    expect(container.querySelectorAll('.pic-box--ghost')).toHaveLength(1);
    expect(container.querySelector('.pic-box--ghost')!.querySelector('.pic-box__symbol')).toBeNull();
    expect(container.querySelectorAll('.pic-box:not(.pic-box--ghost) .pic-box__symbol')).toHaveLength(3);
  });

  it('the symbol is drawn in the type\'s own colours, and the label beside the box carries the number', () => {
    const { container } = render(threeBoxes());
    const symbols = Array.from(container.querySelectorAll('.pic-box__symbol'));
    expect(symbols.map((s) => s.className)).toEqual([
      'pic-box__symbol pic-box__symbol--removed',
      'pic-box__symbol pic-box__symbol--added',
      'pic-box__symbol pic-box__symbol--modified',
    ]);
    expect(Array.from(container.querySelectorAll('.pic-label')).map((l) => l.textContent)).toEqual(['2', '1', '3']);
  });
});
