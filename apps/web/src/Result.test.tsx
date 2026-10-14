// Screen tests for the result screen (Result.tsx). Run by `npm test` through
// vitest + jsdom. TXT and Markdown results are made by the real engine from tiny
// in-memory files. PDF and Word results are the real TXT result with the file
// details and notices of that format put on top (typed), because reading a real
// PDF or Word file here would be heavy and the screen only shows what it is given.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { MESSAGES, compareFiles, formatSize, type FileDetails } from '@diffdoc/engine';
import { Result, type Shown } from './Result.tsx';

// comparer.ts starts the comparison worker, which has no place in a DOM test.
vi.mock('./comparer.ts', () => ({ formatSize }));

afterEach(cleanup);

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
  it('a PDF result shows the pictures-and-layout notice', async () => {
    show(await asFormat('pdf', [MESSAGES.pdfPicturesAndLayoutNotCompared], [2, 2]));
    expect(screen.getByText("Pictures and page layout in PDF files aren't compared yet, so changes to them will not appear in this list.")).toBeTruthy();
    expect(screen.queryByText(MESSAGES.pdfPagesWithoutText)).toBeNull();
  });

  it('a PDF result with a page without text shows both PDF notices', async () => {
    show(await asFormat('pdf', [MESSAGES.pdfPicturesAndLayoutNotCompared, MESSAGES.pdfPagesWithoutText], [2, 2]));
    expect(screen.getByText(MESSAGES.pdfPicturesAndLayoutNotCompared)).toBeTruthy();
    expect(screen.getByText(MESSAGES.pdfPagesWithoutText)).toBeTruthy();
  });

  it('TXT and Markdown results show no notice', async () => {
    for (const [oldName, newName] of [['old.txt', 'new.txt'], ['old.md', 'new.md']] as const) {
      const { container, unmount } = show(await real(oldName, 'One line.\nTwo lines.\n', newName, 'One line.\nTwo changed lines.\n'));
      expect(container.querySelector('.info-notes')).toBeNull();
      expect(container.querySelector('.message')).toBeNull();
      unmount();
    }
  });

  it('a Word result with a picture shows the Word picture notice; one without does not', async () => {
    const withPicture = show(await asFormat('docx', [MESSAGES.wordPicturesNotCompared], [1, 1]));
    expect(screen.getByText("Pictures inside Word files aren't compared yet, so a changed picture will not appear in this list.")).toBeTruthy();
    withPicture.unmount();
    show(await asFormat('docx', [], [1, 1]));
    expect(screen.queryByText(MESSAGES.wordPicturesNotCompared)).toBeNull();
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

describe('the development picture view', () => {
  it('is shown only when it is given', async () => {
    const shown = await asPictures({ name: 'old.png', width: 8, height: 6 }, { name: 'new.png', width: 8, height: 6 });
    const without = show(shown);
    expect(screen.queryByLabelText('Development only: the two files as pictures')).toBeNull();
    without.unmount();
    render(<Result shown={shown} onBack={() => {}} devView={<div aria-label="Development only: the two files as pictures">pictures</div>} />);
    expect(screen.getByLabelText('Development only: the two files as pictures')).toBeTruthy();
  });
});
