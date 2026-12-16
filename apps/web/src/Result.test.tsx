// Screen tests for the result screen (Result.tsx). Run by `npm test` through
// vitest + jsdom. TXT and Markdown results are made by the real engine from tiny
// in-memory files. PDF and Word results are the real TXT result with the file
// details and notices of that format put on top (typed), because reading a real
// PDF or Word file here would be heavy and the screen only shows what it is given.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MESSAGES, SENSITIVITY, compareFiles, formatSize, type ChangeCard, type FileDetails, type Raster } from '@diffdoc/engine';
import { useDecoder } from '../../../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../../../packages/engine/src/readers/raster/sharp-decoder.node.ts';
import { Result, type PictureSources, type Shown } from './Result.tsx';

// comparer.ts starts the comparison worker, which has no place in a DOM test.
vi.mock('./comparer.ts', () => ({ formatSize }));

afterEach(cleanup);

// jsdom does not scroll: a result opening asks the page to start at the top, and the tests watch that call.
const scrollTo = vi.fn();
window.scrollTo = scrollTo as unknown as typeof window.scrollTo;

const bytes = (text: string) => new TextEncoder().encode(text);

async function real(oldName: string, oldText: string, newName: string, newText: string): Promise<Shown> {
  const out = await compareFiles({ name: oldName, bytes: bytes(oldText) }, { name: newName, bytes: bytes(newText) });
  if (out.kind !== 'result') throw new Error(`expected a result, got a refusal: ${out.message}`);
  return out;
}

const txt = () => real('old.txt', 'The cat sat on the mat.\nA dog barked loudly.\n', 'new.txt', 'The cat sat on the rug.\nA dog barked loudly.\n');

/** The real TXT result as a PDF or Word one: its own file details and notices, same changes. */
async function asFormat(format: 'pdf' | 'docx', notices: Shown['notices'], pages: [number | undefined, number | undefined]): Promise<Shown> {
  const base = await txt();
  const details = (d: FileDetails, pageCount: number | undefined): FileDetails => ({
    name: d.name.replace('.txt', `.${format}`), sizeBytes: 120_000, format, ...(pageCount !== undefined ? { pageCount } : {}),
  });
  return {
    ...base,
    fileDetails: { old: details(base.fileDetails.old, pages[0]), new: details(base.fileDetails.new, pages[1]) },
    notices: [...base.notices, ...notices],
  };
}

const show = (shown: Shown) => render(<Result shown={shown} onBack={() => {}} />);
const panel = () => screen.queryByRole('region', { name: 'File details' });

describe('notices (decisions 64 and 83)', () => {
  it('a PDF result shows no pictures-and-layout notice any more (Stage 6 Part E)', async () => {
    const { container } = show(await asFormat('pdf', [], [2, 2]));
    expect(screen.queryByText(/Pictures and page layout in PDF files/)).toBeNull();
    expect(container.querySelector('.info-notes')).toBeNull();
  });

  it('a PDF result shows no notice about pages without text (Stage 7 Part F)', async () => {
    // The pages are read from a scan now, so the temporary notice of decision 83 is gone from the
    // engine as well as from the site.
    const { container } = show(await asFormat('pdf', [], [2, 2]));
    expect(screen.queryByText(/no text to read/)).toBeNull();
    expect(container.querySelector('.info-notes')).toBeNull();
    expect(container.querySelector('.message')).toBeNull();
  });

  it('TXT and Markdown results show no notice', async () => {
    for (const [oldName, newName] of [['old.txt', 'new.txt'], ['old.md', 'new.md']] as const) {
      const { container, unmount } = show(await real(oldName, 'One line.\nTwo lines.\n', newName, 'One line.\nTwo changed lines.\n'));
      expect(container.querySelector('.info-notes')).toBeNull();
      expect(container.querySelector('.message')).toBeNull();
      unmount();
    }
  });

  it('a Word result never shows a picture notice any more (Stage 6 Part G, decision 149)', async () => {
    show(await asFormat('docx', [], [1, 1]));
    expect(screen.queryByText(/Pictures inside Word files/)).toBeNull();
    expect(Object.values(MESSAGES).some((m) => typeof m === 'string' && m.includes('Pictures inside Word files'))).toBe(false);
  });
});

describe('Word pictures (Stage 6 Part G, decision 149)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  const under = { kind: 'underHeading', heading: 'Site photos' } as const;
  const changes: ChangeCard[] = [
    { type: 'Added', label: 'Image added', contentType: 'Image', significance: 'Major', location: under },
    { type: 'Removed', label: 'Image removed', contentType: 'Image', significance: 'Major', location: under },
    { type: 'Modified', label: 'Image changed', contentType: 'Image', significance: 'Major', location: { kind: 'tableRow', table: 1, row: 2 } },
  ];
  const pic = (id: string, line: number, text: string, mark: 'same' | 'added' | 'removed' | 'changed', change: number[]) =>
    ({ id, line, text, mark, changes: change, picture: true });
  const word = (): Shown => ({
    kind: 'result', changes, notices: [],
    fileDetails: {
      old: { name: 'old.docx', sizeBytes: 120_000, format: 'docx' }, new: { name: 'new.docx', sizeBytes: 130_000, format: 'docx' },
    },
    view: {
      kind: 'word',
      rows: [
        { kind: 'pair', old: { id: 'old-b0', line: 1, text: 'Site photos', mark: 'same', changes: [] }, new: { id: 'new-b0', line: 1, text: 'Site photos', mark: 'same', changes: [] } },
        { kind: 'new', new: pic('new-i0', 1, 'Picture · 300 × 188 pt', 'added', [0]) },
        { kind: 'old', old: pic('old-i0', 1, 'Picture · 120 × 80 pt', 'removed', [1]) },
        { kind: 'pair', old: pic('old-i1', 2, 'Picture (EMF) · 90 × 60 pt', 'changed', [2]), new: pic('new-i1', 2, 'Picture (EMF) · 90 × 60 pt', 'changed', [2]) },
      ],
      targets: ['new-i0', 'old-i0', 'new-i1'],
    },
  } as Shown);

  it('lists Image added, Image removed and Image changed with their locations, and no picture views (VIEW-14)', () => {
    show(word());
    for (const label of ['Image added', 'Image removed', 'Image changed']) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Under "Site photos"').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Table 1, row 2').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('tab').map((t) => t.textContent?.trim())).toEqual(['Side by Side', 'Redline', 'Text View', 'Raw Changes']);
  });

  it('draws each picture as a framed placeholder row: added highlighted, removed and the old side of a change struck through', () => {
    const { container } = show(word());
    const rows = Array.from(container.querySelectorAll('.para--picture'));
    expect(rows.map((r) => r.id)).toEqual(['new-i0', 'old-i0', 'old-i1', 'new-i1']);
    expect(container.querySelector('#new-i0 ins')?.textContent).toBe('Picture · 300 × 188 pt');
    expect(container.querySelector('#old-i0 del')?.textContent).toBe('Picture · 120 × 80 pt');
    expect(container.querySelector('#old-i1 del')?.textContent).toBe('Picture (EMF) · 90 × 60 pt');
    expect(container.querySelector('#new-i1 ins')?.textContent).toBe('Picture (EMF) · 90 × 60 pt');
  });

  it('a card click jumps to its picture row, in Side by Side and in Redline (NAV-1)', () => {
    const { container } = show(word());
    fireEvent.click(screen.getAllByText('Image removed')[0]!);
    expect(container.querySelector('#old-i0')!.className).toContain('para--current');
    fireEvent.click(screen.getByRole('tab', { name: 'Redline' }));
    fireEvent.click(screen.getAllByText('Image changed')[0]!);
    expect(container.querySelector('#new-i1')!.className).toContain('para--current');
    // Redline shows a changed picture's old placeholder struck through, then the new one.
    expect(container.querySelector('#old-i1 del')).toBeTruthy();
  });
});

describe('the markers of a scanned card (Stage 7 Part E, SPEC 3.10)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};

  /** A Text changed card that came from a reading, with the markers the engine gives it. */
  const scanned = (markers: ChangeCard['markers']): ChangeCard => ({
    type: 'Modified', label: 'Text changed', contentType: 'Text', significance: 'Major', location: { kind: 'line', line: 3 },
    markers, detail: { words: [{ op: 'removed', text: 'Tuesday' }, { op: 'added', text: 'Thursday' }] },
  } as ChangeCard);
  /** The result of a scanned pair: the card, and the paragraph it is on. */
  const scan = (markers: ChangeCard['markers']): Shown => ({
    kind: 'result', changes: [scanned(markers)], notices: [MESSAGES.scanned],
    fileDetails: {
      old: { name: 'old.pdf', sizeBytes: 120_000, format: 'pdf', pageCount: 1 },
      new: { name: 'new.pdf', sizeBytes: 130_000, format: 'pdf', pageCount: 1 },
    },
    view: {
      kind: 'word',
      rows: [{ kind: 'pair',
        old: { id: 'old-b0', line: 3, text: 'The water is off on Tuesday morning.', mark: 'changed', changes: [0], words: [{ op: 'removed', text: 'Tuesday' }] },
        new: { id: 'new-b0', line: 3, text: 'The water is off on Thursday morning.', mark: 'changed', changes: [0], words: [{ op: 'added', text: 'Thursday' }] } }],
      targets: ['new-b0'],
    },
  } as Shown);
  const list = () => within(screen.getByRole('complementary', { name: 'Changes' }).querySelector('ol')!).getAllByRole('button');

  it('shows "Read from a scan" as words on the card, and says why a card is "Unsure"', () => {
    show(scan(['Read from a scan']));
    expect(list()[0]!.querySelector('.change__markers')?.textContent).toBe('Read from a scan');
    expect(within(list()[0]!).queryByText('Unsure')).toBeNull();
  });

  it('an "Unsure" card says why, in one short line', () => {
    show(scan(['Read from a scan', 'Unsure']));
    const card = list()[0]!;
    expect(card.querySelector('.change__markers')?.textContent).toBe('Read from a scanUnsure');
    expect(card.querySelector('.change__reason')?.textContent).toBe('This part of the scan was hard to read.');
    expect(MESSAGES.unsureReason).toBe('This part of the scan was hard to read.');
  });

  it('a card with no markers shows none', () => {
    show(scan(undefined));
    expect(list()[0]!.querySelector('.change__markers')).toBeNull();
    expect(list()[0]!.querySelector('.change__reason')).toBeNull();
  });

  it('shows the markers on the paragraph in Side by Side and in Redline', () => {
    const { container } = show(scan(['Read from a scan', 'Unsure']));
    const markers = () => Array.from(container.querySelectorAll('.para__text .marker')).map((m) => m.textContent);
    expect(markers()).toEqual(['Read from a scan', 'Unsure', 'Read from a scan', 'Unsure']);
    fireEvent.click(screen.getByRole('tab', { name: 'Redline' }));
    expect(markers()).toEqual(['Read from a scan', 'Unsure']);
  });

  it('the scan notice is shown for a scanned file', () => {
    show(scan(['Read from a scan']));
    expect(screen.getByText(MESSAGES.scanned)).toBeTruthy();
  });
});

describe('Word section layout (Stage 6 Part H, decision 150)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  const section = (oldValue: string, newValue: string): ChangeCard => ({
    type: 'Modified', label: 'Page layout changed', contentType: 'Page', significance: 'Major',
    location: { kind: 'section', section: 1 }, oldValue, newValue,
  } as ChangeCard);
  // The view has no ref for this card, so its target is undefined: no mark, no jump (decision 150).
  const word = (card: ChangeCard): Shown => ({
    kind: 'result', changes: [card], notices: [],
    fileDetails: {
      old: { name: 'old.docx', sizeBytes: 120_000, format: 'docx' }, new: { name: 'new.docx', sizeBytes: 130_000, format: 'docx' },
    },
    view: {
      kind: 'word',
      rows: [{ kind: 'pair',
        old: { id: 'old-b0', line: 1, text: 'The visitor centre opens in the spring.', mark: 'same', changes: [] },
        new: { id: 'new-b0', line: 1, text: 'The visitor centre opens in the spring.', mark: 'same', changes: [] } }],
      targets: [undefined],
    },
  } as Shown);
  const list = () => within(screen.getByRole('complementary', { name: 'Changes' }).querySelector('ol')!).getAllByRole('button');
  const line = (c: HTMLElement) => [c.querySelector('.change__label')?.textContent, c.querySelector('.change__where')?.textContent, c.querySelector('.change__detail')?.textContent];

  it('a portrait to landscape card shows its label, Section 1 and the old to new values', () => {
    show(word(section('Portrait', 'Landscape')));
    expect(list().map(line)).toEqual([['Page layout changed', 'Section 1', 'Portrait → Landscape']]);
    expect(screen.getAllByRole('tab').map((t) => t.textContent?.trim())).toEqual(['Side by Side', 'Redline', 'Text View', 'Raw Changes']);
  });

  it('an A4 to US Letter card shows the paper names', () => {
    show(word(section('A4', 'US Letter')));
    expect(list().map(line)).toEqual([['Page layout changed', 'Section 1', 'A4 → US Letter']]);
  });

  it('a card where only one file sets a page size shows "not set" for the missing side', () => {
    show(word(section('A4 Portrait', 'not set')));
    expect(list().map(line)).toEqual([['Page layout changed', 'Section 1', 'A4 Portrait → not set']]);
  });

  it('the card draws no mark in the document (NAV-1: it jumps nowhere)', () => {
    const { container } = show(word(section('Portrait', 'Landscape')));
    fireEvent.click(list()[0]!);
    expect(container.querySelectorAll('.para--current')).toHaveLength(0);
    expect(container.querySelectorAll('.change--current').length).toBe(1);
  });
});

describe('File details panel (decision 84)', () => {
  const rowsOf = () => within(panel()!).getAllByRole('row').slice(1).map((r) => Array.from(r.children, (c) => c.textContent));

  it('a PDF pair shows File name, File size, Format and Pages, old beside new', async () => {
    show(await asFormat('pdf', [], [2, 3]));
    expect(rowsOf()).toEqual([
      ['File name', 'old.pdf', 'new.pdf'],
      ['File size', '120 KB', '120 KB'],
      ['Format', 'PDF', 'PDF'],
      ['Pages', '2', '3'],
    ]);
  });

  it('a TXT pair has no Pages row', async () => {
    show(await txt());
    expect(rowsOf().map((r) => r[0])).toEqual(['File name', 'File size', 'Format']);
  });

  it('a code pair shows each file\'s own name (Stage 12 Part H, 12.24)', async () => {
    show(await real('old.py', 'def add(a, b):\n    return a + b\n', 'new.py', 'def add(a, b):\n    return a + c\n'));
    expect(rowsOf().find((r) => r[0] === 'Format')?.slice(1)).toEqual(['Python', 'Python']);
  });

  it('a mixed pair shows each file\'s own name (Stage 12 Part H, 12.24)', async () => {
    show(await real('old.txt', 'alpha\nbeta\n', 'new.py', 'alpha\ngamma\n'));
    expect(rowsOf().find((r) => r[0] === 'Format')?.slice(1)).toEqual(['TXT', 'Python']);
  });

  it('a pasted pair shows TXT (Stage 12 Part H, 12.24)', async () => {
    show(await real('Pasted old text.txt', 'alpha\nbeta\n', 'Pasted new text.txt', 'alpha\ngamma\n'));
    expect(rowsOf().find((r) => r[0] === 'Format')?.slice(1)).toEqual(['TXT', 'TXT']);
  });

  it('a byte-identical pair does not show the panel', async () => {
    show(await real('old.txt', 'Same.\n', 'new.txt', 'Same.\n'));
    expect(screen.getByText(MESSAGES.identical)).toBeTruthy();
    expect(panel()).toBeNull();
  });

  it('"No differences found" (different files, no changes) shows the panel', async () => {
    // Different bytes, same words once spacing is ignored.
    const out = await compareFiles({ name: 'old.txt', bytes: bytes('Same words.\n') }, { name: 'new.txt', bytes: bytes('Same  words.\n') }, { ignoreSpacing: true });
    if (out.kind !== 'result') throw new Error('expected a result');
    show(out);
    expect(screen.getAllByText(MESSAGES.noDifferences).length).toBeGreaterThan(0);
    expect(panel()).not.toBeNull();
  });

  it('a result with no change and no verdict from the engine never reads "No differences found"', async () => {
    const base = await asPictures({ name: 'old.png', width: 8, height: 6 }, { name: 'new.png', width: 8, height: 6 });
    show({ ...base, changes: [], notices: [] });
    expect(screen.queryByText(MESSAGES.noDifferences)).toBeNull();
    expect(screen.queryByText(MESSAGES.identical)).toBeNull();
  });

  it('never adds to the change count or the change list', async () => {
    show(await txt());
    expect(screen.getByText('1 change detected')).toBeTruthy();
    const list = screen.getByRole('complementary', { name: 'Changes' }).querySelector('ol')!;
    expect(list.querySelectorAll('li')).toHaveLength(1);
    expect(list.contains(panel())).toBe(false);
  });
});

describe('a PDF result so far, while its pages are drawn (Stage 6 Part E, decision 145)', () => {
  it('shows the cards so far, their summary and the picture progress line; the whole result replaces it', async () => {
    const base = await asFormat('pdf', [], [2, 2]);
    const pending = { ...base, pending: { done: 1, pairs: 4 } };
    const { container, rerender } = render(<Result shown={pending} onBack={() => {}} />);
    expect(screen.getByText('1 change detected')).toBeTruthy();
    // The line on the screen has the exact count; the live region beside it moves in steps (decision 201).
    expect(container.querySelector('.pending__label')?.textContent).toBe(MESSAGES.checkingPictures(1, 4));
    expect(container.querySelector('.pending [role=status]')?.textContent).toBe(MESSAGES.checkingPictures(1, 4));
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('25');
    // Select the card, then the whole result arrives with a card before it.
    fireEvent.click(container.querySelector('[data-change="0"]')!);
    const layout = { type: 'Modified', label: 'Page layout changed', contentType: 'Page', significance: 'Major', location: { kind: 'page', page: 1 } } as ChangeCard;
    rerender(<Result shown={{ ...base, changes: [layout, ...base.changes] }} onBack={() => {}} />);
    expect(container.querySelector('.pending')).toBeNull();
    expect(screen.getByText('2 changes detected')).toBeTruthy();
    expect(container.querySelector('.change--current')?.getAttribute('data-change')).toBe('1');
  });

  it('a page size card shows its sizes as one line under its location (decision 147); the count does not change', async () => {
    const base = await asFormat('pdf', [], [2, 2]);
    const size = { type: 'Modified', label: 'Page layout changed', contentType: 'Page', significance: 'Major', location: { kind: 'page', page: 1 },
      oldValue: '595 × 842 pt', newValue: '612 × 792 pt', group: 'page-size' } as ChangeCard;
    const { container } = show({ ...base, changes: [size] });
    expect(container.querySelector('[data-change="0"] .change__detail')?.textContent).toBe('595 × 842 pt → 612 × 792 pt');
    expect(screen.getByText('1 change detected')).toBeTruthy();
  });

  it('with no card so far: no tick, no "No differences found", the progress line instead', async () => {
    const base = await asFormat('pdf', [], [2, 2]);
    const { container } = show({ ...base, changes: [], notices: [], pending: { done: 0, pairs: 3 } });
    expect(container.querySelector('.pending__label')?.textContent).toBe(MESSAGES.checkingPictures(0, 3));
    expect(screen.queryByText(MESSAGES.noDifferences)).toBeNull();
    expect(container.querySelector('.nothing__icon')).toBeNull();
    expect(MESSAGES.checkingPictures(1, 1)).toBe('Checking pictures and page layout: 1 of 1 page done');
  });
});

describe('summary line', () => {
  it('1 added, 0 removed, 7 modified reads "8 changes detected" with the three counts', async () => {
    const sentence = (n: number) => `Section ${n} says the quick brown fox jumps over the lazy dog today.`;
    const oldText = Array.from({ length: 7 }, (_, k) => sentence(k + 1)).join('\n\n') + '\n';
    const newText = Array.from({ length: 7 }, (_, k) => sentence(k + 1).replace('jumps', 'leaps')).join('\n\n')
      + '\n\nA completely new closing paragraph about something else.\n';
    const { container } = show(await real('old.txt', oldText, 'new.txt', newText));
    const summary = container.querySelector('.summary')!;
    expect(summary.textContent).toBe('8 changes detected · 1 added · 0 removed · 7 modified');
  });
});

/** The real TXT result as a picture pair: its own file details (dimensions, resolution), same changes. */
async function asPictures(
  old: { name: string; width: number; height: number; dpi?: [number, number] },
  now: { name: string; width: number; height: number; dpi?: [number, number] },
): Promise<Shown> {
  const base = await txt();
  const details = (p: typeof old): FileDetails => ({
    name: p.name, sizeBytes: 48_000, format: p.name.endsWith('.png') ? 'png' : 'jpg', dimensions: { width: p.width, height: p.height },
    ...(p.dpi ? { resolution: { x: p.dpi[0], y: p.dpi[1] } } : {}),
  });
  return { ...base, fileDetails: { old: details(old), new: details(now) } };
}

describe('File details for pictures (Stage 5)', () => {
  const rowsOf = () => within(panel()!).getAllByRole('row').slice(1).map((r) => Array.from(r.children, (c) => c.textContent));

  it('shows Dimensions and Resolution, and no Pages row', async () => {
    show(await asPictures({ name: 'old.png', width: 800, height: 600, dpi: [72, 72] }, { name: 'new.jpg', width: 400, height: 300, dpi: [300, 300] }));
    expect(rowsOf()).toEqual([
      ['File name', 'old.png', 'new.jpg'],
      ['File size', '48 KB', '48 KB'],
      ['Format', 'PNG', 'JPG'],
      ['Dimensions', '800 × 600', '400 × 300'],
      ['Resolution', '72 DPI', '300 DPI'],
    ]);
  });

  it('writes a resolution that differs by direction as "300 × 150 DPI"', async () => {
    show(await asPictures({ name: 'old.png', width: 8, height: 6, dpi: [300, 150] }, { name: 'new.png', width: 8, height: 6, dpi: [300, 300] }));
    expect(rowsOf().at(-1)).toEqual(['Resolution', '300 × 150 DPI', '300 DPI']);
  });

  it('says "Unknown" for the side that stores no resolution', async () => {
    show(await asPictures({ name: 'old.png', width: 8, height: 6 }, { name: 'new.png', width: 8, height: 6, dpi: [96, 96] }));
    expect(rowsOf().at(-1)).toEqual(['Resolution', 'Unknown', '96 DPI']);
  });

  it('hides the Resolution row when neither file stores one', async () => {
    show(await asPictures({ name: 'old.png', width: 8, height: 6 }, { name: 'new.png', width: 8, height: 6 }));
    expect(rowsOf().map((r) => r[0])).toEqual(['File name', 'File size', 'Format', 'Dimensions']);
  });
});

/** A picture result made by hand: Dimensions changed, then two areas with crops (Stage 5 Part C). */
function areaResult(): Shown {
  const crop = (w: number, h: number): Raster => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(200) });
  const crops = { old: crop(40, 30), new: crop(40, 30) };
  const changes: ChangeCard[] = [
    { type: 'Modified', label: 'Format changed', contentType: 'Metadata', significance: 'Major', location: { kind: 'wholeFile' }, oldValue: 'PNG', newValue: 'JPG' },
    { type: 'Modified', label: 'Area changed', contentType: 'Image', significance: 'Major', location: { kind: 'area', area: 1, position: 'top right' }, detail: { box: { x: 560, y: 70, width: 160, height: 110 }, crops } },
    { type: 'Removed', label: 'Area removed', contentType: 'Image', significance: 'Major', location: { kind: 'area', area: 2, position: 'bottom left' }, detail: { box: { x: 91, y: 413, width: 118, height: 112 }, crops } },
  ];
  const details = (name: string, format: 'png' | 'jpg'): FileDetails => ({ name, sizeBytes: 48_000, format, dimensions: { width: 800, height: 600 } });
  return { kind: 'result', changes, fileDetails: { old: details('old.png', 'png'), new: details('new.jpg', 'jpg') }, notices: [] };
}

const sources = (): PictureSources => ({
  old: { name: 'old.png', size: { width: 800, height: 600 }, url: 'blob:old' },
  new: { name: 'new.jpg', size: { width: 800, height: 600 }, url: 'blob:new' },
});

describe('area cards (Stage 5 Part C)', () => {
  // jsdom has no canvas: the crops draw nothing here, but are on the page.
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  // Nor matchMedia or scrolling, which jumping to a change uses (NAV-1).
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};

  it('each area card shows its label, its numbered location and a crop from the old and the new picture', () => {
    show(areaResult());
    const list = screen.getByRole('complementary', { name: 'Changes' }).querySelector('ol')!;
    const cards = within(list).getAllByRole('button');
    expect(cards.map((c) => c.querySelector('.change__label')?.textContent)).toEqual(['Format changed', 'Area changed', 'Area removed']);
    expect(within(cards[1]!).getByText('Area 1 · top right')).toBeTruthy();
    const crops = within(cards[1]!).getAllByRole('img');
    expect(crops.map((c) => c.getAttribute('aria-label'))).toEqual(['Area 1, old picture', 'Area 1, new picture']);
    expect(crops.map((c) => [c.getAttribute('width'), c.getAttribute('height')])).toEqual([['40', '30'], ['40', '30']]);
    expect(within(cards[0]!).queryAllByRole('img')).toHaveLength(0);
    expect(screen.getByText('3 changes detected')).toBeTruthy();
  });

  it('Side by Side shows the old and the new picture from their blob URLs, with numbered boxes on the side each area belongs to', () => {
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} pictures={sources()} />);
    const [oldImg, newImg] = Array.from(container.querySelectorAll<HTMLImageElement>('.pv__stage img'));
    expect([oldImg!.getAttribute('src'), newImg!.getAttribute('src')]).toEqual(['blob:old', 'blob:new']);
    expect([oldImg!.alt, newImg!.alt]).toEqual(['Old version: old.png', 'New version: new.jpg']);
    const [oldStage, newStage] = Array.from(container.querySelectorAll<HTMLElement>('.pv__stage'));
    // Area removed on the old picture, Area changed on the new one. The number is beside the box and the
    // symbol is drawn inside it (colour is never the only signal, Stage 11 Part F decision 201).
    const labels = (side: 0 | 1) => Array.from(container.querySelectorAll('.pv__pane')[side]!.querySelectorAll('.pic-label')).map((l) => l.textContent);
    expect(labels(0)).toEqual(['2']);
    expect(labels(1)).toEqual(['1']);
    const symbols = (side: 0 | 1) => Array.from(container.querySelectorAll('.pv__pane')[side]!.querySelectorAll('.pic-box .pic-box__symbol')).map((s) => s.textContent);
    expect(symbols(0)).toEqual(['−']);
    expect(symbols(1)).toEqual(['~']);
    expect(within(newStage!).getByLabelText('Area 1, modified').style.left).toBe('560px');
    expect(within(newStage!).queryByLabelText('Area 2, removed')).toBeNull();
  });
});

describe('move amounts and sizes on the whole-file cards (decisions 109 and 128(b))', () => {
  const whole = { type: 'Modified', significance: 'Major', location: { kind: 'wholeFile' } } as const;
  const moved = (cards: ChangeCard[]): Shown => ({ ...areaResult(), changes: cards });
  const list = () => within(screen.getByRole('complementary', { name: 'Changes' }).querySelector('ol')!).getAllByRole('button');
  const line = (card: HTMLElement) => [card.querySelector('.change__label')?.textContent, card.querySelector('.change__where')?.textContent, card.querySelector('.change__detail')?.textContent];

  it('each card keeps its label and "Whole file" and adds the amount under them', () => {
    show(moved([
      { ...whole, label: 'Dimensions changed', contentType: 'Metadata', oldValue: '1536 × 2048', newValue: '2048 × 1536' },
      { ...whole, label: 'Image shifted', contentType: 'Image', detail: { dx: 0, dy: -120 } },
      { ...whole, label: 'Image shifted', contentType: 'Image', detail: { dx: 16, dy: 8 } },
      { ...whole, label: 'Image shifted', contentType: 'Image', detail: { dx: -30, dy: 0 } },
      { ...whole, label: 'Image scaled', contentType: 'Image', detail: { percent: 125 } },
      { ...whole, label: 'Image rotated', contentType: 'Image', detail: { degrees: 90, direction: 'clockwise' } },
    ]));
    expect(list().map(line)).toEqual([
      ['Dimensions changed', 'Whole file', '1536 × 2048 → 2048 × 1536'],
      ['Image shifted', 'Whole file', '120 px up'],
      ['Image shifted', 'Whole file', '16 px right and 8 px down'],
      ['Image shifted', 'Whole file', '30 px left'],
      ['Image scaled', 'Whole file', '125%'],
      ['Image rotated', 'Whole file', '90° clockwise'],
    ]);
  });

  it('the selected card says its amount after "Change N of M", which a screen reader hears; an area card does not', () => {
    show(moved([
      { ...whole, label: 'Image shifted', contentType: 'Image', detail: { dx: 0, dy: -120 } },
      ...areaResult().changes.slice(1, 2),
      { ...whole, label: 'Format changed', contentType: 'Metadata', oldValue: 'PNG', newValue: 'JPG' },
    ]));
    const where = () => document.querySelector('.stepper__where')!;
    expect(where().getAttribute('aria-live')).toBe('polite');
    fireEvent.click(list()[0]!);
    expect(where().textContent).toBe('Change 1 of 3: Image shifted, 120 px up');
    fireEvent.click(list()[1]!);
    expect(where().textContent).toBe('Change 2 of 3');
    fireEvent.click(list()[2]!);
    expect(where().textContent).toBe('Change 3 of 3'); // Format changed: not asked for, unchanged
  });

  it('the counts and the number of cards do not change', () => {
    show(moved([{ ...whole, label: 'Image rotated', contentType: 'Image', detail: { degrees: 1, direction: 'clockwise' } }]));
    expect(list()).toHaveLength(1);
    expect(screen.getByText('1 change detected')).toBeTruthy();
  });
});

describe('Metadata changed cards as one grouped row (decisions 93 and 128(c), RES-4)', () => {
  type Group = NonNullable<ChangeCard['group']>;
  const G1 = 'metadata' as unknown as Group, G2 = 'other' as unknown as Group;
  const meta = (property: string, group: Group = G1): ChangeCard => ({ type: 'Modified', label: 'Metadata changed', contentType: 'Metadata', significance: 'Minor', location: { kind: 'wholeFile' }, oldValue: 'a', detail: { property }, group } as ChangeCard);
  const five = (): Shown => ({ ...areaResult(), changes: [
    { type: 'Modified', label: 'Dimensions changed', contentType: 'Metadata', significance: 'Major', location: { kind: 'wholeFile' }, oldValue: '800 × 600', newValue: '600 × 800' },
    meta('Make'), meta('Model'), meta('DateTimeOriginal'),
    { type: 'Modified', label: 'Image rotated', contentType: 'Image', significance: 'Major', location: { kind: 'wholeFile' }, detail: { degrees: 90, direction: 'clockwise' } },
  ] });
  const head = () => screen.getByRole('button', { name: /Metadata changed · 3 fields/ });
  const fields = () => document.getElementById(head().getAttribute('aria-controls')!)!;
  const where = () => document.querySelector('.stepper__where')!.textContent;

  it('shows the three fields as one closed row with the count, and the summary still counts every card', () => {
    show(five());
    expect(head().getAttribute('aria-expanded')).toBe('false');
    expect(within(head()).getByText('Whole file')).toBeTruthy();
    expect(fields().hidden).toBe(true);
    expect(screen.getByText('5 changes detected')).toBeTruthy();
    expect(where()).toBe('5 changes');
    // The rows of the list: Dimensions, the group, Image rotated.
    const list = screen.getByRole('complementary', { name: 'Changes' }).querySelector('ol')!;
    expect([...list.children].map((li) => li.querySelector('.change__label')?.textContent)).toEqual(['Dimensions changed', 'Metadata changed · 3 fields', 'Image rotated']);
  });

  it('opens to the fields, each a button that names its field, reachable by keyboard and screen reader', () => {
    show(five());
    fireEvent.click(head());
    expect(head().getAttribute('aria-expanded')).toBe('true');
    expect(fields().hidden).toBe(false);
    const buttons = within(fields()).getAllByRole('button');
    expect(buttons.map((b) => b.querySelector('.change__detail')?.textContent)).toEqual(['Make', 'Model', 'DateTimeOriginal']);
    for (const b of buttons) expect(b.tabIndex).toBe(0);
    fireEvent.click(buttons[1]!);
    expect(buttons[1]!.getAttribute('aria-current')).toBe('true');
    expect(where()).toBe('Change 3 of 5');
    fireEvent.click(head());
    expect(fields().hidden).toBe(true);
  });

  it('Next and Previous go through every field, opening the row, and keep "Change N of M" right', () => {
    show(five());
    const next = screen.getByRole('button', { name: /Next/ }), previous = screen.getByRole('button', { name: /Previous/ });
    fireEvent.click(next);
    expect(where()).toMatch(/^Change 1 of 5/);
    expect(fields().hidden).toBe(true);
    fireEvent.click(next);
    expect(where()).toBe('Change 2 of 5');
    expect(fields().hidden).toBe(false); // opened by itself
    expect(within(fields()).getAllByRole('button')[0]!.getAttribute('aria-current')).toBe('true');
    fireEvent.click(next); fireEvent.click(next); fireEvent.click(next);
    expect(where()).toBe('Change 5 of 5: Image rotated, 90° clockwise');
    fireEvent.click(previous);
    expect(where()).toBe('Change 4 of 5');
    expect(within(fields()).getAllByRole('button')[2]!.getAttribute('aria-current')).toBe('true');
  });

  it('a single Metadata changed card stays a card of its own, naming its field; cards of different groups are not joined', () => {
    show({ ...areaResult(), changes: [meta('Make'), meta('Model', G2)] });
    expect(screen.queryByRole('button', { name: /fields/ })).toBeNull();
    const list = screen.getByRole('complementary', { name: 'Changes' }).querySelector('ol')!;
    expect(within(list).getAllByRole('button').map((b) => b.querySelector('.change__detail')?.textContent)).toEqual(['Make', 'Model']);
  });
});

describe('a group of changes is one line with a count (SPEC section 4, RES-4, decision 152 (c))', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};

  const old = ['Step one: unpack the box and check every part against the list.',
    'Step two: attach the legs to the frame with the long screws.',
    'Step three: fit the shelves and tighten every screw by hand.',
    'Safety note: keep small parts away from children at all times.'];
  const edited = 'Safety note: keep small parts away from children and pets at all times.';
  // The safety note moves to the top and is edited in the same edit (answer key text-06).
  const movedAndEdited = () => real('old.txt', old.join('\n\n') + '\n', 'new.txt', [edited, old[0], old[1], old[2]].join('\n\n') + '\n');

  const rows = () => [...screen.getByRole('complementary', { name: 'Changes' }).querySelector('ol')!.children]
    .map((li) => li.querySelector('.change__label')?.textContent);
  const head = () => screen.getByRole('button', { name: /Paragraph moved · 2 changes/ });
  const fields = () => document.getElementById(head().getAttribute('aria-controls')!)!;
  const where = () => document.querySelector('.stepper__where')!.textContent;

  it('a paragraph that moved and was edited is one line with its count, and the summary still counts both cards', async () => {
    show(await movedAndEdited());
    expect(rows()).toEqual(['Paragraph moved · 2 changes']);
    expect(within(head()).getByText('Line 7 → Line 1')).toBeTruthy();
    expect(screen.getByText('2 changes detected')).toBeTruthy();
    expect(where()).toBe('2 changes');
  });

  it('a click opens the group, and each card in it can still be chosen', async () => {
    show(await movedAndEdited());
    expect(head().getAttribute('aria-expanded')).toBe('false');
    expect(fields().hidden).toBe(true);
    fireEvent.click(head());
    expect(head().getAttribute('aria-expanded')).toBe('true');
    expect(fields().hidden).toBe(false);
    const cards = within(fields()).getAllByRole('button');
    expect(cards.map((c) => c.querySelector('.change__label')?.textContent)).toEqual(['Paragraph moved', 'Text changed']);
    for (const card of cards) expect(card.tabIndex).toBe(0);
    // The first card: the move.
    fireEvent.click(cards[0]!);
    expect(cards[0]!.getAttribute('aria-current')).toBe('true');
    expect(where()).toBe('Change 1 of 2');
    // The second card: the edit of the same paragraph.
    fireEvent.click(cards[1]!);
    expect(cards[1]!.getAttribute('aria-current')).toBe('true');
    expect(where()).toBe('Change 2 of 2');
    // The card keeps its own place: the moved card names both places, the edit names the new one.
    expect(cards[0]!.querySelector('.change__where')?.textContent).toBe('Line 7 → Line 1');
    expect(cards[1]!.querySelector('.change__where')?.textContent).toBe('Line 1');
  });

  it('Next and Previous walk through the cards of the group and open the line by themselves', async () => {
    show(await movedAndEdited());
    const next = screen.getByRole('button', { name: /Next/ }), previous = screen.getByRole('button', { name: /Previous/ });
    fireEvent.click(next);
    expect(where()).toBe('Change 1 of 2');
    expect(fields().hidden).toBe(false); // opened by itself
    fireEvent.click(next);
    expect(where()).toBe('Change 2 of 2');
    expect(within(fields()).getAllByRole('button')[1]!.getAttribute('aria-current')).toBe('true');
    fireEvent.click(previous);
    expect(where()).toBe('Change 1 of 2');
  });
});

describe('selecting a change in the picture view (NAV-1 to NAV-3, Stage 5 Part F1)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  const stage = (c: HTMLElement, side: 0 | 1) => c.querySelectorAll<HTMLElement>('.pv__stage')[side]!;

  it('clicking a card highlights its box on the picture it belongs to and marks its place, with the same number, on the other', () => {
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} pictures={sources()} />);
    expect(container.querySelectorAll('.pic-box--current')).toHaveLength(0);
    fireEvent.click(screen.getAllByText('Area changed')[0]!);
    // Area changed (1) is on the new picture; its place on the old one is dashed.
    const onNew = within(stage(container, 1)).getByLabelText('Area 1, modified');
    const onOld = within(stage(container, 0)).getByLabelText('Area 1, modified');
    expect(onNew.className).toContain('pic-box--current');
    expect(onNew.className).not.toContain('pic-box--ghost');
    expect(onOld.className).toContain('pic-box--ghost');
    expect(Array.from(container.querySelectorAll('.pv__pane')[0]!.querySelectorAll('.pic-label--ghost')).map((l) => l.textContent)).toEqual(['1']);
    expect(within(stage(container, 0)).getByLabelText('Area 2, removed').className).not.toContain('pic-box--current');
    // The card shows as selected.
    const card = screen.getAllByText('Area changed')[0]!.closest('button')!;
    expect(card.getAttribute('aria-current')).toBe('true');
    expect(card.className).toContain('change--current');
  });

  it('Next and Previous move the selection from one box to the next, on both sides', () => {
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} pictures={sources()} />);
    const next = screen.getByRole('button', { name: /Next/ }), previous = screen.getByRole('button', { name: /Previous/ });
    fireEvent.click(next); // Format changed: a whole-file card, no box
    expect(container.querySelectorAll('.pic-box--current')).toHaveLength(0);
    fireEvent.click(next); // Area 1
    expect(stage(container, 1).querySelector('.pic-box--current')!.getAttribute('aria-label')).toBe('Area 1, modified');
    fireEvent.click(next); // Area 2, removed, on the old picture
    expect(stage(container, 0).querySelector('.pic-box--current:not(.pic-box--ghost)')!.getAttribute('aria-label')).toBe('Area 2, removed');
    expect(stage(container, 1).querySelector('.pic-box--ghost')!.getAttribute('aria-label')).toBe('Area 2, removed');
    fireEvent.click(previous);
    expect(stage(container, 1).querySelector('.pic-box--current')!.getAttribute('aria-label')).toBe('Area 1, modified');
  });

  it('brings a box that is out of sight into view, and leaves the view alone when it is already in sight', () => {
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} pictures={sources()} />);
    const inSight = stage(container, 1).style.transform;
    fireEvent.click(screen.getAllByText('Area changed')[0]!);
    expect(stage(container, 1).style.transform).toBe(inSight);
    expect((screen.getByRole('button', { name: 'Reset to fit' }) as HTMLButtonElement).disabled).toBe(true);
    // Zoom in far, away from Area 2 (bottom left); selecting it moves both pictures to it.
    for (let k = 0; k < 6; k++) fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const zoomed = stage(container, 1).style.transform;
    fireEvent.click(screen.getAllByText('Area removed')[0]!);
    expect(stage(container, 1).style.transform).not.toBe(zoomed);
    expect(stage(container, 0).style.transform).toBe(stage(container, 1).style.transform);
  });
});

describe('a file with an orientation tag (Stage 5 Part F1)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  it('is drawn from the upright pixels DiffDoc made, not loaded as the original file', () => {
    const raster: Raster = { width: 400, height: 300, data: new Uint8ClampedArray(400 * 300 * 4) };
    const both = { ...sources(), old: { name: 'old.png', size: { width: 800, height: 600 }, raster } };
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} pictures={both} />);
    const [oldStage, newStage] = Array.from(container.querySelectorAll<HTMLElement>('.pv__stage'));
    expect(oldStage!.querySelector('img')).toBeNull();
    const canvas = oldStage!.querySelector('canvas')!;
    expect([canvas.width, canvas.height]).toEqual([400, 300]);
    // Drawn at the real size, whatever size the pixels have.
    expect([canvas.style.width, canvas.style.height]).toEqual(['800px', '600px']);
    expect(canvas.getAttribute('aria-label')).toBe('Old version: old.png');
    expect(newStage!.querySelector('img')!.getAttribute('src')).toBe('blob:new');
  });
});

describe('Redline is not offered for pictures (VIEW-14, Stage 5 Part F1)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  it('an image result has the picture tabs and no Redline or Raw Changes; a text result keeps Side by Side and Redline, and has Raw Changes', async () => {
    const pictures = render(<Result shown={areaResult()} onBack={() => {}} pictures={sources()} />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent?.trim())).toEqual(['Side by Side', 'Overlay', 'Slider', 'Fade', 'Flicker']);
    expect(screen.queryByRole('tab', { name: 'Redline' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Raw Changes' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Text View' })).toBeNull();
    pictures.unmount();
    render(<Result shown={await txt()} onBack={() => {}} />);
    expect(screen.getAllByRole('tab').map((t) => t.textContent?.trim())).toEqual(['Side by Side', 'Redline', 'Text View', 'Raw Changes']);
  });

  it('also without the pictures made yet', () => {
    render(<Result shown={areaResult()} onBack={() => {}} />);
    expect(screen.queryByRole('tab', { name: 'Redline' })).toBeNull();
  });
});

describe('zoom and pan of the picture view (VIEW-12, Stage 5 Part F1)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  const stages = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.pv__stage'));
  /** The scale of a stage matrix (no move in these tests: same size, no alignment). */
  const scaleOf = (transform: string) => Number(/matrix\(([^,]+),/.exec(transform)![1]);
  const shownPercent = (c: HTMLElement) => c.querySelector('.pv__zoom')!.textContent;

  it('the zoom buttons move both sides together, and Reset to fit puts both back', () => {
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} pictures={sources()} />);
    const fit = stages(container).map((s) => s.style.transform);
    expect(fit[0]).toBe(fit[1]);
    const reset = screen.getByRole('button', { name: 'Reset to fit' }) as HTMLButtonElement;
    expect(reset.disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const [a, b] = stages(container);
    expect(a!.style.transform).toBe(b!.style.transform);
    expect(scaleOf(a!.style.transform)).toBeCloseTo(scaleOf(fit[0]!) * 1.25, 9);
    expect(reset.disabled).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(stages(container)[0]!.style.transform).not.toBe(fit[0]);
    fireEvent.click(reset);
    expect(stages(container).map((s) => s.style.transform)).toEqual(fit);
  });

  it('the wheel on either pane zooms both; the keys on a pane zoom, move and reset both', () => {
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} pictures={sources()} />);
    const [oldPane, newPane] = Array.from(container.querySelectorAll<HTMLElement>('.pv__pane'));
    const start = shownPercent(container);
    fireEvent.wheel(oldPane!, { deltaY: -200 });
    const zoomed = shownPercent(container);
    expect(Number.parseInt(zoomed!)).toBeGreaterThan(Number.parseInt(start!));
    expect(stages(container)[0]!.style.transform).toBe(stages(container)[1]!.style.transform);
    const before = stages(container)[1]!.style.transform;
    fireEvent.keyDown(newPane!, { key: 'ArrowLeft' });
    expect(stages(container)[1]!.style.transform).not.toBe(before);
    expect(stages(container)[0]!.style.transform).toBe(stages(container)[1]!.style.transform);
    fireEvent.keyDown(newPane!, { key: '+' });
    expect(Number.parseInt(shownPercent(container)!)).toBeGreaterThan(Number.parseInt(zoomed!));
    fireEvent.keyDown(oldPane!, { key: '0' });
    expect(shownPercent(container)).toBe(start);
  });
});

describe('the image sensitivity slider (IMG-7, Stage 5 Part E)', () => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};

  /** Stands in for the worker: the full result at a low cut-off, only the Format card at a high one. */
  const fakeRegroup = (log: number[]) => async (cutoff: number) => {
    log.push(cutoff);
    const full = areaResult();
    const result = cutoff > 0.3 ? { ...full, changes: [full.changes[0]!] } : full;
    // The engine's hidden count (decision 172): what this cut-off hides, against the default one.
    return { result, hidden: Math.max(0, full.changes.length - result.changes.length) };
  };

  it('sits above the change list, and moving it changes the summary counts and the list', async () => {
    const log: number[] = [];
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} regroup={fakeRegroup(log)} />);
    const changes = screen.getByRole('complementary', { name: 'Changes' });
    const slider = within(changes).getByRole('slider', { name: 'Sensitivity' }) as HTMLInputElement;
    expect(changes.querySelector('.sensitivity')!.nextElementSibling!.tagName).toBe('OL');
    expect(container.querySelector('.summary')!.textContent).toBe('3 changes detected · 0 added · 1 removed · 2 modified');
    fireEvent.change(slider, { target: { value: '0' } });
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe('1 change detected · 0 added · 0 removed · 1 modified'), { timeout: 10_000 });
    expect(log).toEqual([0.5]);
    // The card, and the "Show them" of the hidden line under the slider (decision 172). The three
    // type toggles of the filters (Stage 8 Part E1, decision 173) are buttons of their own, not counted here.
    expect(within(changes).getAllByRole('button').filter((b) => !b.closest('.filters'))).toHaveLength(2);
    fireEvent.change(slider, { target: { value: '100' } });
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe('3 changes detected · 0 added · 1 removed · 2 modified'), { timeout: 10_000 });
    expect(log).toHaveLength(2);
    expect(log[1]).toBeCloseTo(0.05, 9);
  });

  it('below the default cut-off the hidden line says what is hidden, and "Show them" puts the slider back (decision 172)', async () => {
    const log: number[] = [];
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} regroup={fakeRegroup(log)} />);
    const slider = within(screen.getByRole('complementary', { name: 'Changes' })).getByRole('slider', { name: 'Sensitivity' }) as HTMLInputElement;
    // At the default there is nothing hidden, so there is no line.
    expect(container.querySelector('.sensitivity__hidden')).toBeNull();

    // Low: the cut-off hides two of the three changes. The count is the engine's.
    fireEvent.change(slider, { target: { value: '0' } });
    await waitFor(() => expect(container.querySelector('.sensitivity__hidden')?.textContent).toBe('2 changes hidden at this sensitivity · Show them'));

    // "Show them" puts the slider back to the default, and the default result is on screen again.
    fireEvent.click(screen.getByRole('button', { name: 'Show them' }));
    expect(slider.value).toBe('84');
    expect(container.querySelector('.sensitivity__hidden')).toBeNull();
    expect(container.querySelector('.summary')!.textContent).toBe('3 changes detected · 0 added · 1 removed · 2 modified');
  });

  it('img-35 at Low: the list is empty because the change is hidden, and the screen does not say there are no differences (decision 172)', async () => {
    // The real answer-key pair, compared by the real engine; sharp decodes the JPEGs, as in `npm run eval`.
    useDecoder(sharpDecoder);
    const dir = '../../answer-key/pairs/img-35-noise-and-small-edit/';
    let regroupAt: ((cutoff: number) => Shown) | undefined;
    const out = await compareFiles({ name: 'old.jpg', bytes: readFileSync(`${dir}old.jpg`) }, { name: 'new.jpg', bytes: readFileSync(`${dir}new.jpg`) },
      {}, { onRegroup: (r) => { regroupAt = r as (cutoff: number) => Shown; } });
    if (out.kind !== 'result' || !regroupAt) throw new Error('img-35 did not compare');
    const at = regroupAt;
    const { container } = render(<Result shown={out} onBack={() => {}} regroup={async (cutoff) => {
      const result = at(cutoff);
      // The engine's hidden count (decision 172): what this cut-off hides, against the default one.
      return { result, hidden: Math.max(0, out.changes.length - result.changes.length) };
    }} />);
    const slider = within(screen.getByRole('complementary', { name: 'Changes' })).getByRole('slider', { name: 'Sensitivity' }) as HTMLInputElement;
    // At the default the one change is there.
    expect(container.querySelectorAll('.changes__list [data-change]')).toHaveLength(1);

    // Low: the change is hidden, so the list is empty. The screen does not say there are no differences.
    fireEvent.change(slider, { target: { value: '0' } });
    await waitFor(() => expect(container.querySelector('.sensitivity__hidden')?.textContent).toBe('1 change hidden at this sensitivity · Show them'));
    expect(container.querySelectorAll('.changes__list [data-change]')).toHaveLength(0);
    expect(container.querySelector('.changes__nothing')!.textContent).toBe('No changes shown at this sensitivity.');
    expect(container.querySelector('.changes__nothing .nothing__icon')).toBeNull();
    expect(screen.queryByText(MESSAGES.noDifferences)).toBeNull();
  });

  it('starts at the default sensitivity and says what it ignores in plain words', () => {
    render(<Result shown={areaResult()} onBack={() => {}} regroup={fakeRegroup([])} />);
    const slider = screen.getByRole('slider', { name: 'Sensitivity' }) as HTMLInputElement;
    const note = `Ignores colour differences under ${Math.round(SENSITIVITY * 100)}%`;
    expect(screen.getByText(note)).toBeTruthy();
    expect(slider.getAttribute('aria-valuetext')).toBe(note.replace('Ignores', 'Ignoring'));
  });

  it('stays on screen when no area is left, so the user can turn it back up', async () => {
    const none = { ...areaResult(), changes: [], notices: [MESSAGES.noDifferences] };
    render(<Result shown={none} onBack={() => {}} regroup={fakeRegroup([])} />);
    expect(screen.getByRole('slider', { name: 'Sensitivity' })).toBeTruthy();
  });

  it('is not shown for documents, for identical pictures, or when no regroup is given', async () => {
    const regroup = fakeRegroup([]);
    const { unmount } = render(<Result shown={await txt()} onBack={() => {}} regroup={regroup} />);
    expect(screen.queryByRole('slider')).toBeNull();
    unmount();
    const same = render(<Result shown={{ ...areaResult(), changes: [], notices: [MESSAGES.identical] }} onBack={() => {}} regroup={regroup} />);
    expect(screen.queryByRole('slider')).toBeNull();
    same.unmount();
    render(<Result shown={areaResult()} onBack={() => {}} />);
    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('keeps focus while the real img-04 goes from no card to many and back (Stage 8 Part B, decision 11)', async () => {
    // The real answer-key pair, compared by the real engine; sharp decodes the JPEGs, as in `npm run eval`.
    useDecoder(sharpDecoder);
    const dir = '../../answer-key/pairs/img-04-resaved-jpg/';
    let regroupAt: ((cutoff: number) => Shown) | undefined;
    const out = await compareFiles({ name: 'old.jpg', bytes: readFileSync(`${dir}old.jpg`) }, { name: 'new.jpg', bytes: readFileSync(`${dir}new.jpg`) },
      {}, { onRegroup: (r) => { regroupAt = r as (cutoff: number) => Shown; } });
    if (out.kind !== 'result' || !regroupAt) throw new Error('img-04 did not compare');
    const at = regroupAt;
    const { container } = render(<Result shown={out} onBack={() => {}} regroup={async (cutoff) => ({ result: at(cutoff), hidden: 0 })} />);
    const slider = screen.getByRole('slider', { name: 'Sensitivity' }) as HTMLInputElement;
    const cards = () => container.querySelectorAll('.changes__list [data-change]').length;
    const summary = () => container.querySelector('.summary')?.textContent;
    // The counts img-04 really gives (measured 2026-11-14): none at the default (position 84), 29 at High (100),
    // 39 at position 98, and none again at the default.
    expect(slider.value).toBe('84');
    expect(cards()).toBe(0);
    expect(screen.getByText(MESSAGES.noDifferences)).toBeTruthy();
    slider.focus();
    const steps: [string, number, string | undefined][] = [
      ['100', 29, '29 changes detected · 3 added · 0 removed · 26 modified'],
      ['98', 39, undefined],
      ['84', 0, undefined],
      ['100', 29, undefined],
      ['84', 0, undefined],
    ];
    for (const [value, count, line] of steps) {
      fireEvent.change(slider, { target: { value } });
      await waitFor(() => expect(cards()).toBe(count));
      if (line) expect(summary()).toBe(line);
      if (count === 0) expect(summary()).toBeUndefined();
      // The same element, never drawn again, and it still has focus.
      expect(screen.getByRole('slider', { name: 'Sensitivity' })).toBe(slider);
      expect(document.activeElement).toBe(slider);
    }
  });
});

/** A picture result of many small areas on a 1600 x 1200 picture, as the 200-area review pair is. */
function manyAreas(count: number): Shown {
  const base = areaResult();
  const crops = (base.changes[1] as Extract<ChangeCard, { label: 'Area changed' }>).detail.crops;
  const changes: ChangeCard[] = Array.from({ length: count }, (_, k) => ({
    type: 'Modified', label: 'Area changed', contentType: 'Image', significance: 'Major',
    location: { kind: 'area', area: k + 1, position: 'top left' },
    detail: { box: { x: 20 + (k % 20) * 78, y: k < 20 ? 0 : 20 + Math.floor(k / 20) * 110, width: 40, height: 40 }, crops },
  }));
  return { ...base, changes, fileDetails: { old: { ...base.fileDetails.old, dimensions: { width: 1600, height: 1200 } }, new: { ...base.fileDetails.new, dimensions: { width: 1600, height: 1200 } } } };
}
const bigSources = (): PictureSources => ({
  old: { name: 'old.png', size: { width: 1600, height: 1200 }, url: 'blob:old' },
  new: { name: 'new.jpg', size: { width: 1600, height: 1200 }, url: 'blob:new' },
});

describe('selecting a change at the fit and zoomed in (Stage 5 Part F1 fix)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  const transforms = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>('.pv__stage')).map((s) => s.style.transform);
  const reset = () => screen.getByRole('button', { name: 'Reset to fit' }) as HTMLButtonElement;

  it('at the fit, selecting any change moves nothing and leaves Reset to fit off', () => {
    const { container } = render(<Result shown={manyAreas(60)} onBack={() => {}} pictures={bigSources()} />);
    const fit = transforms(container);
    for (const k of [0, 1, 19, 20, 59]) {
      fireEvent.click(screen.getAllByText('Area changed')[k]!);
      expect(transforms(container)).toEqual(fit);
      expect(reset().disabled).toBe(true);
    }
    fireEvent.click(screen.getByRole('button', { name: /Next/ }));
    expect(transforms(container)).toEqual(fit);
    expect(reset().disabled).toBe(true);
  }, 60_000);

  it('zoomed in, a box in sight leaves the view alone; one outside is moved in at the same zoom, and both sides move together', () => {
    const { container } = render(<Result shown={manyAreas(60)} onBack={() => {}} pictures={bigSources()} />);
    for (let k = 0; k < 6; k++) fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    const zoomed = transforms(container);
    const scaleOf = (t: string) => Number(/matrix\(([^,]+),/.exec(t)![1]);
    // Zoom in about the middle of the pane: the first box (top left) is out of sight, a middle one is in sight.
    fireEvent.click(screen.getAllByText('Area changed')[0]!);
    const moved = transforms(container);
    expect(moved[0]).not.toBe(zoomed[0]);
    expect(moved[0]).toBe(moved[1]);
    expect(scaleOf(moved[0]!)).toBeCloseTo(scaleOf(zoomed[0]!), 9);
    // Selecting it again, now in sight: nothing moves.
    fireEvent.click(screen.getAllByText('Area changed')[1]!);
    fireEvent.click(screen.getAllByText('Area changed')[0]!);
    const again = transforms(container);
    fireEvent.click(screen.getAllByText('Area changed')[0]!);
    expect(transforms(container)).toEqual(again);
    expect(reset().disabled).toBe(false);
  }, 60_000);
});

describe('the number labels of the picture view (Stage 5 Part F1 fix)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView ??= () => {};
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  const labelRects = (c: HTMLElement, side: 0 | 1) => Array.from(c.querySelectorAll('.pv__pane')[side]!.querySelectorAll<HTMLElement>('.pic-label'))
    .map((l) => ({ x: parseFloat(l.style.left), y: parseFloat(l.style.top), width: parseFloat(l.style.width), height: parseFloat(l.style.height), text: l.textContent }));
  // jsdom gives a pane 400 x 300 (the label layer gets one pixel less in width).
  const expectClear = (rects: ReturnType<typeof labelRects>) => {
    for (const r of rects) { expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(399); expect(r.y + r.height).toBeLessThanOrEqual(300); }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i]!, b = rects[j]!;
      expect(a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height).toBe(false);
    }
  };

  it('with many areas at the fit, no label is cut off by the pane and none touches another; some are left out', () => {
    const { container } = render(<Result shown={manyAreas(60)} onBack={() => {}} pictures={bigSources()} />);
    const rects = labelRects(container, 1);
    expect(rects.length).toBeGreaterThan(0);
    expect(rects.length).toBeLessThan(60);
    expectClear(rects);
    expect(container.querySelectorAll('.pv__pane')[1]!.querySelectorAll('.pic-box')).toHaveLength(60); // every box is still drawn
  }, 60_000);

  it('at the fit the selected change has its number on both sides, and the labels stay clear at every zoom', () => {
    const { container } = render(<Result shown={manyAreas(60)} onBack={() => {}} pictures={bigSources()} />);
    fireEvent.click(screen.getAllByText('Area changed')[0]!);
    for (const side of [0, 1] as const) expect(labelRects(container, side).map((r) => r.text)).toContain('1');
    // Every zoom is looked at, and every one of them only once: eight steps in (1.25 to 1.25^8), then
    // the fit again (the same view as eight steps out: a step out undoes the step in), then four steps
    // out (0.8, 0.64, 0.512 and 0.5, the smallest the view goes). The old twelve steps out looked at
    // the same views twice (once on the way down through the steps in, once on the way out), so they
    // are looked at once now: the test draws 60 areas and zooms, and every step of it is a drawing
    // of the whole view.
    // The zoom of the picture on screen: the first number of the stage's matrix.
    const zoomOf = () => Number(/matrix\(([^,]+),/.exec(container.querySelector<HTMLElement>('.pv__stage')!.style.transform)![1]);
    const levels: number[] = [zoomOf()];
    for (let k = 0; k < 8; k++) {
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      levels.push(zoomOf());
      for (const side of [0, 1] as const) expectClear(labelRects(container, side));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Reset to fit' }));
    levels.push(zoomOf());
    for (const side of [0, 1] as const) expectClear(labelRects(container, side));
    for (let k = 0; k < 4; k++) {
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      levels.push(zoomOf());
      for (const side of [0, 1] as const) expectClear(labelRects(container, side));
    }
    // Every zoom the test looked at before is looked at now: the fit, the eight steps in and the four
    // steps out (0.8, 0.64, 0.512 and the smallest the view goes) are thirteen different views.
    expect(new Set(levels).size).toBe(13);
  }, 60_000);

  it('the labels are the same for the same view: zooming in and back out does not change them', () => {
    const { container } = render(<Result shown={manyAreas(60)} onBack={() => {}} pictures={bigSources()} />);
    const before = labelRects(container, 1);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(labelRects(container, 1)).toEqual(before);
  }, 60_000);
});

describe('zoom and reset never scroll the page (Stage 5 Part F1 fix)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  it('the buttons, the wheel and the keys leave the page where it is, on a result and on the no-differences page', () => {
    const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
    for (const shown of [areaResult(), { ...areaResult(), changes: [], notices: [MESSAGES.noDifferences] }]) {
      scrollTo.mockClear();
      const { container, unmount } = render(<Result shown={shown} onBack={() => {}} pictures={sources()} />);
      expect(scrollTo).toHaveBeenCalledTimes(1); // opening: start at the top, once
      expect(scrollTo).toHaveBeenCalledWith(0, 0);
      scrolled.mockClear(); scrollTo.mockClear();
      const pane = container.querySelector('.pv__pane')!;
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      fireEvent.wheel(pane, { deltaY: -100 });
      fireEvent.keyDown(pane, { key: '+' });
      fireEvent.keyDown(pane, { key: 'ArrowLeft' });
      fireEvent.click(screen.getByRole('button', { name: 'Reset to fit' }));
      expect(scrolled).not.toHaveBeenCalled();
      expect(scrollTo).not.toHaveBeenCalled();
      unmount();
    }
    scrolled.mockRestore();
  });
});

describe('the picture result on a phone (Stage 5 Part F1 fix)', () => {
  window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

  it('marks a picture result, so one column puts the pictures first and the list in the page; a document result is unmarked', async () => {
    const { container, unmount } = render(<Result shown={areaResult()} onBack={() => {}} pictures={sources()} />);
    expect(container.querySelector('.results__body')!.classList.contains('results__body--pictures')).toBe(true);
    expect(container.querySelector('.changes__list')!.classList.contains('changes__list--pictures')).toBe(true);
    unmount();
    const doc = render(<Result shown={await txt()} onBack={() => {}} />);
    expect(doc.container.querySelector('.results__body')!.classList.contains('results__body--pictures')).toBe(false);
    expect(doc.container.querySelector('.changes__list')!.classList.contains('changes__list--pictures')).toBe(false);
  });

  it('the focus ring of the native controls is drawn with an outline, which WebKit paints on them (Stage 11 Part F, decision 201, styles)', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    // WebKit does not paint a box-shadow on a form control with the browser's own look, so the Ignore
    // switches, the content checkboxes and the sensitivity slider draw their ring with an outline.
    const ring = /\.ignore__switch input:focus-visible,[\s\S]*?\.sensitivity input\[type='range'\]:focus-visible\s*\{([^}]*)\}/.exec(css);
    expect(ring).not.toBeNull();
    expect(ring![1]).toMatch(/outline:\s*3px solid var\(--focus-colour\)/);
    expect(ring![1]).toMatch(/box-shadow:\s*none/);
    // The colour is the ring's own colour.
    expect(css).toMatch(/--focus-colour:\s*rgb\(20 99 255 \/ 0\.45\)/);
  });

  it('the change list is part of the page on a phone, so the page has one scroll and not a scroll box inside it (styles)', () => {
    const css = readFileSync('src/styles.css', 'utf8');
    // Under 1024 px the list is not a box with its own scroll: the page scrolls, and the list goes with it.
    const phone = /@media \(max-width: 1023px\)\s*\{([\s\S]*?)\n\}/.exec(css);
    expect(phone).not.toBeNull();
    expect(phone![1]).toMatch(/\.changes__list\s*\{[^}]*max-height:\s*none;[^}]*overflow-y:\s*visible;/);
  });

  it('a card tapped in one column brings the pictures and the Previous and Next bar into view when they are above the screen', () => {
    const asked = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
    const narrow = vi.spyOn(window, 'matchMedia').mockImplementation(((query: string) => ({ matches: query.includes('max-width: 1023px'), media: query })) as unknown as typeof window.matchMedia);
    const { container } = render(<Result shown={areaResult()} onBack={() => {}} pictures={sources()} />);
    const viewer = container.querySelector('.viewer')!;
    // jsdom has no layout: say where the viewer is. Above the top of the screen: it is brought back.
    viewer.getBoundingClientRect = () => ({ top: -300, bottom: 400 } as DOMRect);
    asked.mockClear();
    fireEvent.click(screen.getAllByText('Area changed')[0]!);
    expect(asked.mock.contexts.filter((el) => el === viewer)).toHaveLength(1);
    // Wholly on the screen: it stays.
    viewer.getBoundingClientRect = () => ({ top: 20, bottom: 500 } as DOMRect);
    container.querySelector('.pv__panes')!.getBoundingClientRect = () => ({ top: 200, bottom: 400 } as DOMRect);
    asked.mockClear();
    fireEvent.click(screen.getAllByText('Area removed')[0]!);
    expect(asked.mock.contexts.filter((el) => el === viewer)).toHaveLength(0);
    narrow.mockRestore(); asked.mockRestore();
  });
});
