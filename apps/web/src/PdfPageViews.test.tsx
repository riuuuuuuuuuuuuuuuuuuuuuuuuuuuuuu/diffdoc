// Screen tests for a PDF result's page views (Stage 6 Part F, VIEW-13, VIEW-14, NAV-1, PRV-6, SPEC decision 148): the
// one tab row, the page picker, and a card taking the views to its page. The worker is a stand-in that draws blank
// pages of A4 at 150 dpi and records what it was asked; jsdom has no canvas, so what is checked is what the page is given.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { formatSize, MESSAGES, type ChangeCard, type FileDetails, type Raster } from '@diffdoc/engine';
import { readFileSync } from 'node:fs';
import { Result, type Shown } from './Result.tsx';

const asked: { old?: number; new?: number }[] = [];
let answer: (pages: { old?: { page: number }; new?: { page: number } }) => unknown = (pages) => ({
  kind: 'drawn', ...(pages.old ? { old: page() } : {}), ...(pages.new ? { new: page() } : {}),
});
const page = (): Raster => ({ width: 1240, height: 1754, data: new Uint8ClampedArray(4) });
vi.mock('./comparer.ts', () => ({
  formatSize,
  comparer: {
    drawPages: (pages: { old?: { page: number }; new?: { page: number } }) => {
      asked.push({ ...(pages.old ? { old: pages.old.page } : {}), ...(pages.new ? { new: pages.new.page } : {}) });
      return Promise.resolve(answer(pages));
    },
  },
}));

window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};
beforeEach(() => { asked.length = 0; });
afterEach(cleanup);

const details = (name: string, pageCount: number): FileDetails => ({ name, sizeBytes: 120_000, format: 'pdf', pageCount });
const at = (page: number) => ({ kind: 'page', page }) as const;
// Old pages 1 2 3, new pages 1 2 3 4: new page 3 added. Card 0 a text edit on page 1, card 1 the image on page 2,
// card 2 the added page 3, card 3 a layout change on page 4 (old page 3).
const changes: ChangeCard[] = [
  { type: 'Modified', label: 'Text changed', contentType: 'Paragraph', significance: 'Major', location: { kind: 'startOfDocument' }, oldValue: 'a', newValue: 'b' } as unknown as ChangeCard,
  { type: 'Modified', label: 'Image changed', contentType: 'Image', significance: 'Major', location: at(2) },
  { type: 'Added', label: 'Page added', contentType: 'Page', significance: 'Major', location: at(3) },
  { type: 'Modified', label: 'Page layout changed', contentType: 'Page', significance: 'Major', location: at(4) },
];
const para = (id: string, page: number, text: string, mark: 'same' | 'changed', change: number[]) => ({ id, page, line: 1, text, mark, changes: change });
function pdf(extra: Partial<Shown> = {}): Shown {
  return {
    kind: 'result', changes, notices: [],
    fileDetails: { old: details('old.pdf', 3), new: details('new.pdf', 4) },
    view: { kind: 'word', rows: [{ kind: 'pair', old: para('o1', 1, 'a', 'changed', [0]), new: para('n1', 1, 'b', 'changed', [0]) }], targets: ['n1', undefined, undefined, undefined] },
    pdfPages: {
      rows: [{ old: 1, new: 1 }, { old: 2, new: 2 }, { new: 3 }, { old: 3, new: 4 }],
      boxes: [{ card: 1, side: 'new', page: 2, box: { x: 100, y: 200, width: 625, height: 390 } }],
    },
    ...extra,
  } as Shown;
}
const files = { old: new File(['x'], 'old.pdf'), new: new File(['y'], 'new.pdf') };
const show = (shown: Shown = pdf()) => render(<Result shown={shown} onBack={() => {}} pdfFiles={files} />);
const tabNames = () => screen.getAllByRole('tab').map((t) => t.textContent?.trim());
const picker = () => screen.getByRole('combobox', { name: /Page, 4 in all/ }) as HTMLSelectElement;

describe('the tab row of a PDF result (VIEW-13, VIEW-14)', () => {
  it('is one row: the four text views (Raw Changes since Stage 8 Part E3, decision 175; Text View since Part F, decision 176), then the five page views', () => {
    show();
    expect(tabNames()).toEqual(['Side by Side', 'Redline', 'Text View', 'Raw Changes', 'Pages', 'Overlay', 'Slider', 'Fade', 'Flicker']);
    expect(screen.getByRole('tab', { name: 'Side by Side' }).getAttribute('aria-selected')).toBe('true');
  });

  it('a text view draws no page; the arrow keys reach every tab, and a page view draws its page', async () => {
    show();
    expect(asked).toEqual([]);
    expect(screen.queryByRole('group', { name: 'Page' })).toBeNull();
    const first = screen.getByRole('tab', { name: 'Side by Side' });
    first.focus();
    fireEvent.keyDown(first, { key: 'End' });
    expect(document.activeElement?.textContent?.trim()).toBe('Flicker');
    await waitFor(() => expect(asked).toEqual([{ old: 1, new: 1 }]));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement?.textContent?.trim()).toBe('Side by Side');
    expect(screen.queryByRole('group', { name: 'Page' })).toBeNull();
  });

  it('a PDF with nothing changed has no text views but still opens its pages, as a picture pair does', async () => {
    show(pdf({ changes: [], notices: [] }));
    expect(tabNames()).toEqual(['Pages', 'Overlay', 'Slider', 'Fade', 'Flicker']);
    expect(screen.getByRole('tab', { name: 'Pages' }).getAttribute('aria-selected')).toBe('true');
    await waitFor(() => expect(asked).toEqual([{ old: 1, new: 1 }]));
  });

  it('a PDF result without a page list (the engine gave none) keeps the text views only', () => {
    const { pdfPages: _, ...rest } = pdf();
    show(rest as Shown);
    expect(tabNames()).toEqual(['Side by Side', 'Redline', 'Text View', 'Raw Changes']);
  });

  it('on a 390 px phone the seven tabs wrap four, then three, each at least 44 px tall (styles)', async () => {
    const css = readFileSync('src/styles.css', 'utf8');
    expect(css).toMatch(/\.tabs--pdf \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); \}/);
    expect(css).toMatch(/\.tabs--pdf \.tab \{ min-height: 44px;/);
    show();
    expect(screen.getByRole('tablist').className).toContain('tabs--pdf');
  });
});

describe('the page picker (VIEW-13, decision 148)', () => {
  it('opens on the first page with a change, lists every page with its changes in words, and draws only that page', async () => {
    show();
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    expect(screen.getByRole('group', { name: 'Page' })).toBeTruthy();
    const options = within(picker()).getAllByRole('option').map((o) => o.textContent);
    expect(options).toEqual(['Page 1 · 1 change', 'Page 2 · 1 change', 'Page 3 (only in the new file) · 1 change', 'Page 4 (old page 3) · 1 change']);
    expect(picker().value).toBe('0');
    await waitFor(() => expect(asked).toEqual([{ old: 1, new: 1 }]));
    await screen.findByRole('img', { name: 'Old version: old.pdf, page 1' });
  });

  it('Next page draws the next page and lets the one before go; Previous is off on the first page', async () => {
    show();
    fireEvent.click(screen.getByRole('tab', { name: 'Overlay' }));
    await screen.findByRole('img', { name: 'New version: new.pdf, page 1' });
    expect((screen.getByRole('button', { name: /Previous page/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Next page/ }));
    await screen.findByRole('img', { name: 'New version: new.pdf, page 2' });
    expect(screen.queryByRole('img', { name: 'New version: new.pdf, page 1' })).toBeNull();
    expect(asked).toEqual([{ old: 1, new: 1 }, { old: 2, new: 2 }]);
  });

  it('a page only the new file has: the old pane says so in words, and only the new page is drawn', async () => {
    show();
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    fireEvent.change(picker(), { target: { value: '2' } });
    expect(await screen.findByText('No old page: this page was added.')).toBeTruthy();
    expect(asked.at(-1)).toEqual({ new: 3 });
    fireEvent.click(screen.getByRole('tab', { name: 'Fade' }));
    expect(await screen.findByText('This page is only in the new file.')).toBeTruthy();
    expect(screen.queryByRole('slider', { name: /Fade/ })).toBeNull();
  });

  it('a file that cannot be read any more: its message in the pane, nothing else breaks', async () => {
    answer = () => ({ kind: 'refused', file: 'new', message: 'This file could not be read. It may have changed or been moved since you chose it.' });
    try {
      show();
      fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
      expect((await screen.findByRole('alert')).textContent).toMatch(/could not be read/);
    } finally {
      answer = (pages) => ({ kind: 'drawn', ...(pages.old ? { old: page() } : {}), ...(pages.new ? { new: page() } : {}) });
    }
  });

  it('while the pictures are still checked, nothing is drawn', () => {
    show(pdf({ pending: { done: 1, pairs: 3 } }));
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    expect(screen.getByText(/can be viewed when the pictures and page layout are checked/)).toBeTruthy();
    expect(asked).toEqual([]);
  });
});

describe('a page drawn smaller than its full size (Stage 10 Part F2, decision 195)', () => {
  it('a page over the 4,000 px cap says so, in a quiet line under the page', async () => {
    answer = (pages) => ({ kind: 'drawn', ...(pages.old ? { old: page() } : {}), ...(pages.new ? { new: page() } : {}), oldSmaller: true, newSmaller: true });
    try {
      show();
      fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
      expect(await screen.findByText(MESSAGES.pageDrawnSmaller)).toBeTruthy();
    } finally {
      answer = (pages) => ({ kind: 'drawn', ...(pages.old ? { old: page() } : {}), ...(pages.new ? { new: page() } : {}) });
    }
  });

  it('a page that fits says nothing', async () => {
    show();
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    await screen.findByRole('img', { name: 'Old version: old.pdf, page 1' });
    expect(screen.queryByText(MESSAGES.pageDrawnSmaller)).toBeNull();
  });
});

describe('a card takes the page views to its page (NAV-1, decision 148)', () => {
  it('in a page view, a card picks its page; the image card selects its box', async () => {
    const { container } = show();
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    fireEvent.click(screen.getByRole('button', { name: /Image changed/ }));
    expect(picker().value).toBe('1');
    await waitFor(() => expect(container.querySelector('.pic-box--current')).not.toBeNull());
    const box = container.querySelector('.pic-box--current') as HTMLElement;
    expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual(['100px', '200px', '625px', '390px']);
    fireEvent.click(screen.getByRole('button', { name: /Page added/ }));
    expect(picker().value).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: /Text changed/ }));
    expect(picker().value).toBe('0');
  });

  it('a Page layout changed card has the whole new page as its box', async () => {
    const { container } = show();
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    fireEvent.click(screen.getByRole('button', { name: /Page layout changed/ }));
    expect(picker().value).toBe('3');
    await waitFor(() => expect(container.querySelector('.pic-box--current')).not.toBeNull());
    const box = container.querySelector('.pic-box--current') as HTMLElement;
    expect([box.style.left, box.style.top, box.style.width, box.style.height]).toEqual(['0px', '0px', '1240px', '1754px']);
  });

  it('in a text view, an image or layout card opens Pages at its page; a text card stays in the text view', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: /Text changed/ }));
    expect(screen.getByRole('tab', { name: 'Side by Side' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Image changed/ }));
    expect(screen.getByRole('tab', { name: 'Pages' }).getAttribute('aria-selected')).toBe('true');
    expect(picker().value).toBe('1');
  });

  it('closing the result lets go of the page shown (PRV-6)', async () => {
    const { unmount } = show();
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    await screen.findByRole('img', { name: 'Old version: old.pdf, page 1' });
    act(() => unmount());
    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('an Image moved card has a box on each page (decision 148 (d))', () => {
  const moved: Shown = pdf({
    changes: [{ type: 'Modified', label: 'Image moved', contentType: 'Image', significance: 'Major', location: at(1), oldLocation: at(1) }],
    view: { kind: 'word', rows: [], targets: [undefined] },
    pdfPages: {
      rows: [{ old: 1, new: 1 }],
      boxes: [
        { card: 0, side: 'old', page: 1, box: { x: 150, y: 875, width: 625, height: 390 } },
        { card: 0, side: 'new', page: 1, box: { x: 150, y: 1083, width: 625, height: 390 } },
      ],
    },
  } as Partial<Shown>);
  const place = (el: Element | null) => { const s = (el as HTMLElement).style; return [s.left, s.top, s.width, s.height]; };

  it('unselected: the old place on the old page, the new place on the new page, one number each', async () => {
    const { container } = show(moved);
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    await screen.findByRole('img', { name: 'New version: new.pdf, page 1' });
    const panes = container.querySelectorAll('.pv__pane');
    expect(place(panes[0]!.querySelector('.pic-box'))).toEqual(['150px', '875px', '625px', '390px']);
    expect(place(panes[1]!.querySelector('.pic-box'))).toEqual(['150px', '1083px', '625px', '390px']);
  });

  it('selected: thick on the new page at its new place, dashed with the same number on the old page at its old place', async () => {
    const { container } = show(moved);
    fireEvent.click(screen.getByRole('tab', { name: 'Pages' }));
    await screen.findByRole('img', { name: 'New version: new.pdf, page 1' });
    fireEvent.click(screen.getByRole('button', { name: /Image moved/ }));
    const panes = container.querySelectorAll('.pv__pane');
    await waitFor(() => expect(panes[1]!.querySelector('.pic-box--current:not(.pic-box--ghost)')).not.toBeNull());
    expect(place(panes[1]!.querySelector('.pic-box--current:not(.pic-box--ghost)'))).toEqual(['150px', '1083px', '625px', '390px']);
    expect(place(panes[0]!.querySelector('.pic-box--ghost'))).toEqual(['150px', '875px', '625px', '390px']);
    expect(panes[0]!.querySelectorAll('.pic-box').length).toBe(1);
    expect(panes[0]!.querySelector('.pic-label--ghost')?.textContent).toBe('1 ~');
  });

  it('in a one-pane view both places are on the one page: the new one thick, the old one dashed', async () => {
    const { container } = show(moved);
    fireEvent.click(screen.getByRole('tab', { name: 'Overlay' }));
    await screen.findByRole('img', { name: 'New version: new.pdf, page 1' });
    fireEvent.click(screen.getByRole('button', { name: /Image moved/ }));
    await waitFor(() => expect(container.querySelector('.pic-box--ghost')).not.toBeNull());
    expect(place(container.querySelector('.pic-box--ghost'))).toEqual(['150px', '875px', '625px', '390px']);
    expect(place(container.querySelector('.pic-box--current:not(.pic-box--ghost)'))).toEqual(['150px', '1083px', '625px', '390px']);
  });
});
