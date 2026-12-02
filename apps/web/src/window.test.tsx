// Screen tests for the windowed list (Stage 12 Part J, round 3, the owner's answer 12.30): a
// result over the size is drawn as a window (the rows near the screen), and the rows that must be
// there are drawn whatever the screen shows: the row of the current change, and the rows that hold
// the search text. A result at or under the size is drawn whole, exactly as today.
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { buildDocumentView, compareFiles, LIMITS, type DocumentModel, type InputFile } from '@diffdoc/engine';
import { Result, type Shown } from './Result.tsx';

vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

afterEach(cleanup);

/** A code file with `lines` lines, and a copy with one word changed in the line 300. */
function codePair(lines: number): [InputFile, InputFile] {
  // The numbers are padded, so that a search for one line's number finds that line and no other.
  const oldLines = Array.from({ length: lines }, (_, k) => `const value${String(k).padStart(6, '0')} = compute(${100 + k}, ${10 + (k % 90)});`);
  const newLines = [...oldLines];
  newLines[299] = newLines[299]!.replace('compute', 'calculate');
  const bytes = (text: string[]) => new TextEncoder().encode(text.join('\n') + '\n');
  return [
    { name: 'old.js', bytes: bytes(oldLines) },
    { name: 'new.js', bytes: bytes(newLines) },
  ];
}

/** The result of a pair, with the views the worker would build for it. */
async function shownOf(pair: [InputFile, InputFile]): Promise<Shown> {
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(pair[0], pair[1], {}, { onDocuments: (a, b) => { docs = [a, b]; } });
  if (outcome.kind !== 'result') throw new Error(`expected a result, got a refusal: ${outcome.message}`);
  if (!docs) throw new Error('the worker sent no documents');
  return { ...outcome, view: buildDocumentView(docs[0], docs[1], outcome.changes, {}) };
}

const lines = LIMITS.windowRows + 1;

/** The big result, made once: the engine's comparison of the lines is the slow part. */
const bigResult = shownOf(codePair(lines));

/** The result at the size itself: it is drawn whole. */
const atSizeResult = shownOf(codePair(LIMITS.windowRows));

it('a result over the size is drawn as a window: not every row is on the screen', async () => {
  const shown = await bigResult;
  render(<Result shown={shown} onBack={() => {}} />);
  const drawn = document.querySelectorAll('#view-panel .sbs .para').length;
  expect(drawn).toBeGreaterThan(0);
  expect(drawn).toBeLessThan(lines);
});

it('a result at or under the size is drawn whole', async () => {
  const shown = await shownOf(codePair(1000));
  render(<Result shown={shown} onBack={() => {}} />);
  const drawn = document.querySelectorAll('#view-panel .sbs .para').length;
  expect(drawn).toBe(2000); // the two panes, a row each
});

it('a result of exactly LIMITS.windowRows lines is drawn whole, and one line more is a window (12.37)', async () => {
  const atSize = await atSizeResult;
  const { unmount } = render(<Result shown={atSize} onBack={() => {}} />);
  const whole = document.querySelectorAll('#view-panel .sbs .para').length;
  expect(whole).toBe(LIMITS.windowRows * 2); // the two panes, a row each
  unmount();
  const over = await bigResult;
  render(<Result shown={over} onBack={() => {}} />);
  const windowed = document.querySelectorAll('#view-panel .sbs .para').length;
  expect(windowed).toBeGreaterThan(0);
  expect(windowed).toBeLessThan(LIMITS.windowRows);
});

it('the row of the current change is drawn, so the jump to a change finds it', async () => {
  const shown = await bigResult;
  render(<Result shown={shown} onBack={() => {}} />);
  const card = document.querySelector('.changes__list [data-change]');
  expect(card).not.toBeNull();
  fireEvent.click(card!);
  // The change is marked in the view: its row is on the screen.
  const current = document.querySelectorAll('#view-panel .para--current');
  expect(current.length).toBeGreaterThan(0);
});

it('the rows that hold the search text are drawn, whatever the screen shows', async () => {
  const shown = await bigResult;
  const { rerender } = render(<Result shown={shown} onBack={() => {}} />);
  // The search box is above the filters; the text of a line far down the file is searched for.
  const input = document.querySelector('.search__field input') as HTMLInputElement | null;
  expect(input).not.toBeNull();
  fireEvent.change(input!, { target: { value: 'value000200' } });
  rerender(<Result shown={shown} onBack={() => {}} />);
  const drawn = document.querySelector('#view-panel .sbs')?.textContent ?? '';
  // The line 200 is below the screen, and it is drawn because it holds the search text.
  expect(drawn).toContain('value000200');
});
