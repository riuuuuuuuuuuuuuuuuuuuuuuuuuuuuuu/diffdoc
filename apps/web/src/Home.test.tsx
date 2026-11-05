// Home's choice of path for a PDF pair (Stage 6 Part C2 round 3): the Files go to the page workers, except when
// the two files are byte-identical, where nothing needs reading page by page. The worker client is mocked.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MESSAGES, formatSize } from '@diffdoc/engine';
import { Home, readChosen, type Chosen } from './Home.tsx';

const compare = vi.fn(async (..._args: unknown[]): Promise<{ kind: 'cancelled' } | { kind: 'failed'; error: string }> => ({ kind: 'cancelled' }));
vi.mock('./comparer.ts', () => ({ formatSize, comparer: { compare: (...args: unknown[]) => compare(...args) } }));

afterEach(() => { cleanup(); compare.mockClear(); });

/** A tiny PDF's bytes: enough for the front desk, which looks only at the header. */
const pdfBytes = (body: string) => new TextEncoder().encode(`%PDF-1.7\n${body}\n%%EOF\n`);

async function chosen(name: string, body: string): Promise<Chosen> {
  const read = await readChosen(new File([pdfBytes(body)], name, { type: 'application/pdf' }), name.startsWith('old') ? 'old' : 'new');
  if ('kind' in read) throw new Error(read.message);
  return read;
}

async function run(oldBody: string, newBody: string) {
  const files = { old: await chosen('old.pdf', oldBody), new: await chosen('new.pdf', newBody) };
  render(<Home files={files} setFiles={() => {}} onResult={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /Compare Files/ }));
  await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
  return compare.mock.calls[0]!;
}

describe('Home: which path a PDF pair takes', () => {
  it('byte-identical PDFs take the normal path: their bytes, no page workers', async () => {
    const [oldFile, newFile, , , pdf] = await run('1 0 obj << >> endobj', '1 0 obj << >> endobj');
    expect(oldFile).toHaveProperty('bytes');
    expect(newFile).toHaveProperty('bytes');
    expect(oldFile).not.toHaveProperty('blob');
    expect(pdf).toBeUndefined();
  });

  it('different PDFs go to the page workers as Files, with the pdf.js folder', async () => {
    const [oldFile, newFile, , , pdf] = await run('1 0 obj << >> endobj', '2 0 obj << >> endobj');
    expect(oldFile).toHaveProperty('blob');
    expect(newFile).toHaveProperty('blob');
    expect(pdf).toMatchObject({ assetBase: expect.stringMatching(/pdfjs\/$/) });
  });
});

describe('Home: a comparison that failed inside the engine', () => {
  it('shows the plain section 8 message, never the engine\'s own words (a page worker that stopped, R6)', async () => {
    compare.mockResolvedValueOnce({ kind: 'failed', error: 'A page worker stopped: Out of memory' });
    await run('1 0 obj << >> endobj', '2 0 obj << >> endobj');
    expect(await screen.findByText(MESSAGES.unsafe)).toBeTruthy();
    expect(screen.queryByText(/Out of memory/)).toBeNull();
  });
});
