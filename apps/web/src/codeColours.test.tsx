// Stage 12 Part E4: the size rule of the syntax colours.
//
// The owner's answer of 2026-11-27, decision 12.15: "The syntax colours are drawn only when BOTH
// files of the pair are 100 KB or less; a bigger pair is drawn without colours, with one quiet
// line above the view: 'Colours are off for files over 100 KB, so the view stays fast.'"
//
// The tests here prove it on the screen: a pair of exactly 100 KB (100,000 bytes) is drawn with
// the colours and without the quiet line, and a pair of 100 KB and one byte is drawn without the
// colours (no token element at all: the highlighter is not even loaded) and with the quiet line.
//
// 100 KB is 100,000 bytes here, the site's own rule (1 KB = 1,000 bytes, as LIMITS uses
// 1 MB = 1,000,000 bytes). The reviewer's note of 2026-11-28: the first round of this part used
// 102,400 bytes, which was the Windows number and the wrong one for this site.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { MESSAGES, buildDocumentView, compareFiles, type DocumentModel, type FileDetails } from '@diffdoc/engine';
import { Result, type Shown } from './Result.tsx';

// comparer.ts starts the comparison worker, which has no place in a DOM test.
vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));

afterEach(cleanup);

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

const bytes = (text: string) => new TextEncoder().encode(text);

/** A real code result of the engine, with the size of its two files put at the size asked for. */
async function code(sizeBytes: number): Promise<Shown> {
  let docs: [DocumentModel, DocumentModel] | undefined;
  const out = await compareFiles(
    { name: 'old.js', bytes: bytes('const total = 1;\nconst name = "a";\n') },
    { name: 'new.js', bytes: bytes('const total = 2;\nconst name = "a";\n') },
    {},
    { onDocuments: (a, b) => { docs = [a, b]; } },
  );
  if (out.kind !== 'result') throw new Error(`expected a result, got a refusal: ${out.message}`);
  const at = (d: FileDetails): FileDetails => ({ ...d, sizeBytes });
  return {
    ...out,
    fileDetails: { old: at(out.fileDetails.old), new: at(out.fileDetails.new) },
    view: buildDocumentView(docs![0], docs![1], out.changes, {}),
  };
}

describe('the size rule of the syntax colours (decision 12.15)', () => {
  it('a pair of exactly 100 KB (100,000 bytes) is drawn with the colours, and no quiet line', async () => {
    const { container } = render(<Result shown={await code(100_000)} onBack={() => {}} />);
    await waitFor(() => {
      expect(container.querySelectorAll('#view-panel [class*="tok-"]').length).toBeGreaterThan(0);
    }, { timeout: 30_000 });
    expect(screen.queryByText(MESSAGES.coloursOff)).toBeNull();
  });

  it('a pair of 100 KB and one byte is drawn without the colours, and the quiet line says so', async () => {
    const { container } = render(<Result shown={await code(100_001)} onBack={() => {}} />);
    await waitFor(() => {
      expect(screen.queryByText(MESSAGES.coloursOff)).not.toBeNull();
    }, { timeout: 30_000 });
    // The highlighter is not loaded at all, so no token element ever appears: the view waits
    // longer than the chunk needs to arrive (the test above) and there is still no token.
    await new Promise((r) => setTimeout(r, 3000));
    expect(container.querySelectorAll('#view-panel [class*="tok-"]').length).toBe(0);
  });

  it('the quiet line says what the owner wrote, word for word', () => {
    expect(MESSAGES.coloursOff).toBe('Colours are off for files over 100 KB, so the view stays fast.');
  });
});
