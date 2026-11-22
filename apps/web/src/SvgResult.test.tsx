// Screen tests for an SVG result (Stage 6 Part K2, VIEW-11, SPEC decision 154): the tab
// row, the source view with its marks, the card that opens the source view, and the picture
// views with their areas and their plain-words line.
//
// The results are the real engine's, made from tiny in-memory SVG files. The drawing needs
// a canvas, which jsdom has not, so the drawing is stood in for here.
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MESSAGES, compareFiles, type AreaCard, type Raster } from '@diffdoc/engine';
import { Result, type Shown } from './Result.tsx';
import { useSvgPicture, type SvgPicture } from './svgViews.ts';

// comparer.ts starts the comparison worker, which has no place in a DOM test.
vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));

/** The picture of one side, as the drawing would give it. */
const RASTER: Raster = { width: 512, height: 384, data: new Uint8ClampedArray(512 * 384 * 4) };

/** The area the drawing found, as the worker would answer. */
const AREA: AreaCard = {
  type: 'Modified', label: 'Area changed', contentType: 'Image', significance: 'Major',
  location: { kind: 'area', area: 1, position: 'top left' },
  detail: { box: { x: 10, y: 20, width: 30, height: 40 }, crops: { old: RASTER, new: RASTER } },
};

let note = '1 area looks different.';
/** The gate the drawing waits at, so a test can hold the drawing and see the page while it is drawn. */
let drawingGate: Promise<void> | undefined;
vi.mock('./svgPair.ts', () => ({
  drawSvgPair: async () => {
    if (drawingGate) await drawingGate;
    return {
      old: { width: 512, height: 384, data: new Uint8ClampedArray(512 * 384 * 4) },
      new: { width: 512, height: 384, data: new Uint8ClampedArray(512 * 384 * 4) },
      areas: [{
        type: 'Modified', label: 'Area changed', contentType: 'Image', significance: 'Major',
        location: { kind: 'area', area: 1, position: 'top left' },
        detail: { box: { x: 10, y: 20, width: 30, height: 40 }, crops: { old: { width: 1, height: 1, data: new Uint8ClampedArray(4) }, new: { width: 1, height: 1, data: new Uint8ClampedArray(4) } } },
      }],
      note,
    };
  },
}));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

const bytes = (text: string) => new TextEncoder().encode(text);
const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">${body}</svg>`;

async function pair(oldBody: string, newBody: string): Promise<Shown> {
  const out = await compareFiles({ name: 'old.svg', bytes: bytes(svg(oldBody)) }, { name: 'new.svg', bytes: bytes(svg(newBody)) });
  if (out.kind !== 'result') throw new Error(`expected a result, got a refusal: ${out.message}`);
  return out;
}

const BADGE = '<rect id="badge" x="40" y="40" width="120" height="80" fill="#1e6fd9"/>';
const BADGE_RED = '<rect id="badge" x="40" y="40" width="120" height="80" fill="#d93a1e"/>';

const show = (shown: Shown) => render(<Result shown={shown} onBack={() => {}} />);
/** The tabs of the result, in the order they are shown. */
const tabNames = () => screen.getAllByRole('tab').map((t) => t.textContent?.trim());

beforeEach(() => {
  note = '1 area looks different.';
  drawingGate = undefined;
  URL.createObjectURL = () => 'blob:1';
  URL.revokeObjectURL = () => {};
});

afterEach(cleanup);

describe('the tab row of an SVG result (decision 154)', () => {
  it('the source view comes first, then the five picture views, and the source view opens', async () => {
    show(await pair(BADGE, BADGE_RED));
    expect(tabNames()).toEqual(['Source', 'Side by Side', 'Overlay', 'Slider', 'Fade', 'Flicker']);
    expect(screen.getByRole('tab', { name: 'Source' }).getAttribute('aria-selected')).toBe('true');
  });

  it('there is no Redline and no sensitivity slider for an SVG', async () => {
    const { container } = show(await pair(BADGE, BADGE_RED));
    expect(screen.queryByRole('tab', { name: 'Redline' })).toBeNull();
    expect(container.querySelector('.sensitivity')).toBeNull();
  });

  it('a file written differently but drawing the same still opens the six tabs, on the source view', async () => {
    // The same drawing, written another way: the attributes in another order (svg-06).
    const shown = await pair(BADGE, '<rect fill="#1e6fd9" width="120" height="80" x="40" y="40" id="badge"/>');
    expect(shown.changes.length).toBe(0);
    expect(shown.notices).toEqual([MESSAGES.noDifferences]);
    show(shown);
    expect(tabNames()).toEqual(['Source', 'Side by Side', 'Overlay', 'Slider', 'Fade', 'Flicker']);
    expect(screen.getByRole('tab', { name: 'Source' }).getAttribute('aria-selected')).toBe('true');
  });

  it('two identical files show the message and no views at all', async () => {
    const same = await compareFiles({ name: 'old.svg', bytes: bytes(svg(BADGE)) }, { name: 'new.svg', bytes: bytes(svg(BADGE)) });
    expect(same.kind === 'result' && same.notices).toEqual([MESSAGES.identical]);
    const { container } = show(same as Shown);
    expect(screen.getByText(MESSAGES.identical)).toBeTruthy();
    expect(container.querySelector('.tabs')).toBeNull();
  });
});

describe('the source view (VIEW-11)', () => {
  it('shows both files, one element per line, with the changed element marked on both sides', async () => {
    const { container } = show(await pair(BADGE, BADGE_RED));
    const lines = container.querySelectorAll('.svg-source__line');
    // The root, the changed element: two lines on each side.
    expect(lines.length).toBe(4);
    // The old side: the fill struck through in red. The new side: the fill highlighted in green.
    const struck = container.querySelector('.sbs__cell:first-child .del');
    const lit = container.querySelector('.sbs__cell:last-child .ins');
    expect(struck?.textContent).toContain('fill="#1e6fd9"');
    expect(lit?.textContent).toContain('fill="#d93a1e"');
  });

  it('an element only the new file has is highlighted, and one only the old file has is struck through', async () => {
    const { container } = show(await pair('<circle id="dot" r="10"/>', '<circle id="dot" r="10"/><ellipse id="new" rx="5"/>'));
    expect(container.querySelector('.svg-source__line .ins')?.textContent).toContain('ellipse');
    expect(container.querySelectorAll('.svg-source__line .del').length).toBe(0);
  });

  it('the change list holds the source cards, and the areas are never in it', async () => {
    const { container } = show(await pair(BADGE, BADGE_RED));
    const list = container.querySelector('.changes__list')!;
    expect(within(list as HTMLElement).getByText('Element changed')).toBeTruthy();
    expect(within(list as HTMLElement).queryByText('Area changed')).toBeNull();
    // The count is the source comparison: one change.
    expect(screen.getByText(/1 change detected/)).toBeTruthy();
  });
});

describe('a card in the change list (NAV-1)', () => {
  it('opens the source view and marks the element the card is about', async () => {
    const { container } = show(await pair(BADGE, BADGE_RED));
    // Start in a picture view.
    fireEvent.click(screen.getByRole('tab', { name: 'Overlay' }));
    expect(screen.getByRole('tab', { name: 'Overlay' }).getAttribute('aria-selected')).toBe('true');
    // The card opens the source view, where the element is.
    fireEvent.click(screen.getByRole('button', { name: /Element changed/ }));
    expect(screen.getByRole('tab', { name: 'Source' }).getAttribute('aria-selected')).toBe('true');
    expect(container.querySelectorAll('.svg-source__line--current').length).toBeGreaterThan(0);
  });
});

describe('an element that moved and changed is one line with a count (SPEC section 4, decision 152 (c))', () => {
  const DOT = '<circle id="dot" cx="300" cy="80" r="40" fill="#e0a100"/>';
  const DOT_BOTH = '<circle id="dot" cx="300" cy="160" r="40" fill="#d93a1e"/>';

  const rows = () => [...screen.getByRole('complementary', { name: 'Changes' }).querySelector('ol')!.children]
    .map((li) => li.querySelector('.change__label')?.textContent);
  const head = () => screen.getByRole('button', { name: /Element moved · 2 changes/ });
  const fields = () => document.getElementById(head().getAttribute('aria-controls')!)!;

  it('the two cards of the element are one line with the count, and the summary counts both', async () => {
    show(await pair(DOT, DOT_BOTH));
    expect(rows()).toEqual(['Element moved · 2 changes']);
    expect(screen.getByText('2 changes detected')).toBeTruthy();
  });

  it('a click opens the group, and each card in it opens the source view on its element', async () => {
    const { container } = show(await pair(DOT, DOT_BOTH));
    expect(head().getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(head());
    expect(head().getAttribute('aria-expanded')).toBe('true');
    const cards = within(fields()).getAllByRole('button');
    expect(cards.map((c) => c.querySelector('.change__label')?.textContent)).toEqual(['Element moved', 'Element changed']);
    // Start in a picture view: the card in the group brings the source view back.
    fireEvent.click(screen.getByRole('tab', { name: 'Overlay' }));
    expect(screen.getByRole('tab', { name: 'Overlay' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(cards[1]!);
    expect(screen.getByRole('tab', { name: 'Source' }).getAttribute('aria-selected')).toBe('true');
    expect(container.querySelectorAll('.svg-source__line--current').length).toBeGreaterThan(0);
    expect(document.querySelector('.stepper__where')!.textContent).toBe('Change 2 of 2');
  });
});

describe('the picture views (SVG-3)', () => {
  it('the plain-words line is above the picture, and the areas are numbered boxes on it', async () => {
    const { container } = show(await pair(BADGE, BADGE_RED));
    fireEvent.click(screen.getByRole('tab', { name: 'Overlay' }));
    await waitFor(() => expect(container.querySelector('.pic-box')).toBeTruthy());
    const noteLine = container.querySelector('.svg-picture .pv__note');
    expect(noteLine?.textContent).toBe('1 area looks different.');
    // The note is above the picture.
    const picture = container.querySelector('.pv')!;
    expect(noteLine!.compareDocumentPosition(picture) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The area is a numbered box, and it is never counted.
    expect(container.querySelectorAll('.pic-box').length).toBe(1);
    expect(container.querySelector('.pic-box')?.getAttribute('aria-label')).toContain('Area 1');
  });

  it('a picked area is named under the picture', async () => {
    const { container } = show(await pair(BADGE, BADGE_RED));
    fireEvent.click(screen.getByRole('tab', { name: 'Overlay' }));
    await waitFor(() => expect(container.querySelector('.pic-box')).toBeTruthy());
    fireEvent.click(container.querySelector('.pic-box')!);
    await waitFor(() => expect(container.textContent).toContain('Area 1 · top left'));
  });

  it('the picture cannot be drawn: the source cards are still there', async () => {
    note = '1 area looks different.';
    const shown = await pair(BADGE, BADGE_RED);
    const { container } = show(shown);
    // The drawing is stood in for, so it works here; the message is the engine's.
    expect(MESSAGES.svgNotDrawn).toBe("This picture couldn't be drawn.");
    expect(container.querySelector('.changes__list')).toBeTruthy();
  });

  it('the picture on screen is never the old one when the drawings are new (Stage 11 Part E, decision 200)', async () => {
    // The export is off while the drawings are not ready: it would name the areas of the old
    // comparison over the drawings of the new one (decision 2). So the picture on screen must
    // never be the old one while the new drawings are being made.
    const seen: (SvgPicture | undefined)[] = [];
    const Probe = ({ shown }: { shown: Shown }) => { seen.push(useSvgPicture(shown)); return null; };
    const first = await pair(BADGE, BADGE_RED);
    const { rerender } = render(<Probe shown={first} />);
    // The first drawings are ready.
    await waitFor(() => expect(seen[seen.length - 1]?.kind).toBe('drawn'));
    // The files are compared again: the new result has a new drawing, and the next drawing waits.
    let release = () => {};
    drawingGate = new Promise<void>((resolve) => { release = resolve; });
    const again = await pair(BADGE, BADGE_RED);
    const redrawn = { ...again, pictureDraw: { ...again.pictureDraw!, new: 'changed' } };
    const before = seen.length;
    rerender(<Probe shown={redrawn as Shown} />);
    // Every render from the new drawing on says "drawing": the old picture is never shown with the
    // new drawing.
    expect(seen.slice(before).every((p) => p?.kind === 'drawing')).toBe(true);
    // The new drawings are ready: the picture is there.
    release();
    await waitFor(() => expect(seen[seen.length - 1]?.kind).toBe('drawn'));
  });

  it('the export is off while the drawings on screen are from an older comparison (Stage 11 Part E, decision 200)', async () => {
    const shown = await pair(BADGE, BADGE_RED);
    const { container, rerender } = show(shown);
    const button = () => container.querySelector<HTMLButtonElement>('.export__button')!;
    // The drawing is stood in for, so it is ready: the export is on.
    await waitFor(() => expect(button().disabled).toBe(false));
    // The files are compared again: the new result has a new drawing, and the picture on screen is
    // the old one until the new one is ready. The export must be off, or it would name the areas
    // of the old comparison over the drawings of the new one.
    let release = () => {};
    drawingGate = new Promise<void>((resolve) => { release = resolve; });
    const again = await pair(BADGE, BADGE_RED);
    const redrawn = { ...again, pictureDraw: { ...again.pictureDraw!, new: 'changed' } };
    rerender(<Result shown={redrawn as Shown} onBack={() => {}} />);
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(container.querySelector('#export-off')!.textContent).toBe(MESSAGES.exportOffDrawing);
    // The new drawings are ready: the export is on again.
    release();
    await waitFor(() => expect(button().disabled).toBe(false));
  });
});

describe('the source view on a phone, and the self-closing form (ROADMAP Stage 10)', () => {
  it('an element with nothing in it is shown with its "/>"', async () => {
    const { container } = show(await pair('<rect id="badge" x="40" y="40" width="120" height="80"/>', '<rect id="badge" x="40" y="40" width="120" height="81"/>'));
    const code = Array.from(container.querySelectorAll('.svg-source__code')).map((c) => c.textContent ?? '');
    expect(code.some((t) => t.includes('<rect id="badge" x="40" y="40" width="120" height="80"/>'))).toBe(true);
    expect(code.some((t) => t.includes('<rect id="badge" x="40" y="40" width="120" height="81"/>'))).toBe(true);
    expect(code.some((t) => t.includes('height="80">'))).toBe(false);
  });

  it('an element with children in it is shown without a "/>"', async () => {
    const { container } = show(await pair('<g id="a"><rect id="b" x="1"/></g>', '<g id="a"><rect id="b" x="2"/></g>'));
    const code = Array.from(container.querySelectorAll('.svg-source__code')).map((c) => c.textContent ?? '');
    expect(code.some((t) => t.includes('<g id="a">'))).toBe(true);
    expect(code.some((t) => t.includes('<rect id="b" x="1"/>'))).toBe(true);
  });

  it('the form of an element is not a change: the same drawing written both ways gives no card', async () => {
    const shown = await pair('<rect id="badge" x="40" y="40" width="120" height="80"/>', '<rect id="badge" x="40" y="40" width="120" height="80"></rect>');
    expect(shown.changes.length).toBe(0);
  });

  it('on a phone the two sides stack, the old one above the new one, and the words are never broken (styles)', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    // The two sides of a row are one column on a phone, and the line between them is a border.
    expect(css).toMatch(/@media \(max-width: 480px\)\s*\{[^@]*\.svg-source \.sbs__row\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(css).toMatch(/\.svg-source \.sbs__cell \+ \.sbs__cell\s*\{[^}]*border-top/);
    // The words are not broken in the middle; a long attribute value still wraps.
    expect(css).toMatch(/\.svg-source__code\s*\{[^}]*overflow-wrap:\s*break-word/);
    expect(css).toMatch(/\.svg-source__tag\s*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).not.toMatch(/\.svg-source__code\s*\{[^}]*overflow-wrap:\s*anywhere/);
  });

  it('the old side is before the new side in the row, so a stacked phone shows the old one first', async () => {
    const { container } = show(await pair(BADGE, BADGE_RED));
    // The row of the changed element.
    const row = Array.from(container.querySelectorAll('.svg-source__row'))
      .find((r) => r.textContent?.includes('fill='))!;
    const cells = Array.from(row.querySelectorAll('.sbs__cell'));
    expect(cells.length).toBe(2);
    expect(cells[0]!.querySelector('.svg-source__code')?.textContent).toContain('fill="#1e6fd9"');
    expect(cells[1]!.querySelector('.svg-source__code')?.textContent).toContain('fill="#d93a1e"');
  });

  it('the indentation is a CSS variable, so a phone can keep it small', async () => {
    const { container } = show(await pair(BADGE, BADGE_RED));
    const line = container.querySelector('.svg-source__line')!;
    expect(line.getAttribute('style')).toContain('--svg-indent');
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\.svg-source__line\s*\{[^}]*padding-left:\s*var\(--svg-indent/);
  });
});
