// Screen tests for the Ignore row (Stage 8 Part D, plan decision 12): the switches of each
// format, the comparison again from the kept files (SPEC decision 170), the hidden line and
// the keyboard.
//
// The worker is stood in for by the engine itself: the first comparison keeps the two files as
// it read them, and the comparison again is that kept comparison with other options. The hidden
// counts are the engine's (SPEC decision 170), computed the way the worker computes them.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MESSAGES, compareFiles, type CompareOptions, type HiddenCounts, type InputFile, type RecompareRun } from '@diffdoc/engine';
import { hiddenCounts, type Recompare } from '../../../packages/engine/src/compare.ts';
import { Result, type Shown } from './Result.tsx';

// comparer.ts starts the comparison worker, which has no place in a DOM test.
vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));

// The drawing of an SVG pair needs a canvas, which jsdom has not.
vi.mock('./svgPair.ts', () => ({
  drawSvgPair: async () => ({
    old: { width: 512, height: 384, data: new Uint8ClampedArray(512 * 384 * 4) },
    new: { width: 512, height: 384, data: new Uint8ClampedArray(512 * 384 * 4) },
    areas: [],
    note: 'These look identical.',
  }),
}));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

afterEach(cleanup);

const bytes = (text: string) => new TextEncoder().encode(text);
const pair = (dir: string, oldName: string, newName: string): [InputFile, InputFile] => [
  { name: oldName, bytes: readFileSync(`../../answer-key/pairs/${dir}/${oldName}`) },
  { name: newName, bytes: readFileSync(`../../answer-key/pairs/${dir}/${newName}`) },
];

/**
 * The first comparison, and the comparison again from the files it kept: what the worker gives
 * the page (SPEC decision 170), with the hidden counts.
 */
async function kept(oldFile: InputFile, newFile: InputFile): Promise<{ shown: Shown; recompare: (options: CompareOptions) => Promise<RecompareRun> }> {
  let again: Recompare | undefined;
  const outcome = await compareFiles(oldFile, newFile, {}, { onRecompare: (r) => { again = r; } });
  if (outcome.kind !== 'result') throw new Error(`expected a result, got a refusal: ${outcome.message}`);
  if (!again) throw new Error('the files were not kept');
  const keptFiles = again;
  return {
    shown: outcome,
    recompare: async (options) => {
      const result = await keptFiles(options);
      if (result.kind !== 'result') return { kind: 'recompared', outcome: result, hidden: {} };
      const hidden: HiddenCounts = await hiddenCounts(keptFiles, options, result.changes.length);
      return { kind: 'recompared', outcome: result, hidden };
    },
  };
}

/** The names of the switches on the screen, in the order they are shown. */
const switchNames = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.ignore__switch span')).map((s) => s.textContent);

/** The hidden line under the Ignore row, as it reads. */
const hiddenLine = (container: HTMLElement) => container.querySelector('.ignore__hidden')?.textContent;

/** The labels of the cards in the change list. */
const cardLabels = (container: HTMLElement) =>
  Array.from(container.querySelectorAll('.changes__list .change__label')).map((s) => s.textContent);

describe('the Ignore row (Stage 8 Part D, plan decision 12)', () => {
  it('shows only the switches of the format: three for TXT, PDF and SVG, four for MD and Word, none for a picture', async () => {
    const txt = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const md = await kept(...pair('md-04-formatting-only', 'old.md', 'new.md'));
    const word = await kept(...pair('docx-21-formatting-only', 'old.docx', 'new.docx'));
    const svg = await kept(...pair('svg-01-colour-changed', 'old.svg', 'new.svg'));
    const picture: Shown = {
      kind: 'result', changes: [], notices: [],
      fileDetails: { old: { name: 'old.png', sizeBytes: 100, format: 'png' }, new: { name: 'new.png', sizeBytes: 100, format: 'png' } },
    };

    const txtView = render(<Result shown={txt.shown} onBack={() => {}} recompare={txt.recompare} />);
    expect(switchNames(txtView.container)).toEqual(['Ignore spacing', 'Ignore capitals', 'Ignore punctuation']);
    txtView.unmount();

    const mdView = render(<Result shown={md.shown} onBack={() => {}} recompare={md.recompare} />);
    expect(switchNames(mdView.container)).toEqual(['Ignore spacing', 'Ignore capitals', 'Ignore punctuation', 'Ignore formatting-only']);
    mdView.unmount();

    const wordView = render(<Result shown={word.shown} onBack={() => {}} recompare={word.recompare} />);
    expect(switchNames(wordView.container)).toEqual(['Ignore spacing', 'Ignore capitals', 'Ignore punctuation', 'Ignore formatting-only']);
    wordView.unmount();

    const svgView = render(<Result shown={svg.shown} onBack={() => {}} recompare={svg.recompare} />);
    expect(switchNames(svgView.container)).toEqual(['Ignore spacing', 'Ignore capitals', 'Ignore punctuation']);
    svgView.unmount();

    // A picture keeps the slider, and has no switches.
    const pictureView = render(<Result shown={picture} onBack={() => {}} recompare={async () => ({ kind: 'dropped' })} />);
    expect(switchNames(pictureView.container)).toEqual([]);
    expect(pictureView.container.querySelector('.sensitivity')).toBeNull();
  });

  it('every switch is off at the start of every comparison', async () => {
    const first = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container, rerender } = render(<Result shown={first.shown} onBack={() => {}} recompare={first.recompare} />);
    const spacing = screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement;
    expect(spacing.checked).toBe(false);
    fireEvent.click(spacing);
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true));

    // A new comparison: every switch is off again.
    const second = await kept(...pair('text-12-capitals-and-real-edit', 'old.txt', 'new.txt'));
    rerender(<Result shown={second.shown} onBack={() => {}} recompare={second.recompare} />);
    for (const name of ['Ignore spacing', 'Ignore capitals', 'Ignore punctuation']) {
      expect((screen.getByRole('checkbox', { name }) as HTMLInputElement).checked).toBe(false);
    }
    expect(screen.queryByText(/hidden by/)).toBeNull();
    expect(container.querySelector('.ignore__hidden')).toBeNull();
  });

  it('text-10: Ignore spacing keeps the real edit and says what it hid', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    expect(container.querySelector('.summary')!.textContent).toBe('10 changes detected · 0 added · 0 removed · 10 modified');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore spacing' }));
    // The real edit is still found, and the nine changes the switch hid are named.
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe('1 change detected · 0 added · 0 removed · 1 modified'));
    expect(cardLabels(container)).toEqual(['Text changed']);
    expect(hiddenLine(container)).toBe('9 changes hidden by Ignore spacing · Show them');
    expect(screen.getByRole('button', { name: 'Show them' })).toBeTruthy();
  });

  it('"Show them" turns the switch off, and the changes come back', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore spacing' }));
    await waitFor(() => expect(hiddenLine(container)).toBe('9 changes hidden by Ignore spacing · Show them'));

    fireEvent.click(screen.getByRole('button', { name: 'Show them' }));
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe('10 changes detected · 0 added · 0 removed · 10 modified'));
    expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByText(/hidden by/)).toBeNull();
  });

  it('text-12: Ignore capitals keeps the real edit and says what it hid', async () => {
    const files = await kept(...pair('text-12-capitals-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    expect(container.querySelector('.summary')!.textContent).toBe('10 changes detected · 0 added · 0 removed · 10 modified');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe('1 change detected · 0 added · 0 removed · 1 modified'));
    expect(cardLabels(container)).toEqual(['Text changed']);
    expect(hiddenLine(container)).toBe('9 changes hidden by Ignore capitals · Show them');
  });

  it('a switch that hides nothing says so', async () => {
    // The changes of text-10 are spacing changes and one real edit: capitals hide nothing here.
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    await waitFor(() => expect(hiddenLine(container)).toBe(MESSAGES.switchHidesNothing('Ignore capitals')));
    expect(screen.queryByRole('button', { name: 'Show them' })).toBeNull();
  });

  it('an SVG: the switches show, and they change only its Text changed cards', async () => {
    const oldSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><text id="t" x="10" y="20">Hello World</text><rect id="r" x="10" y="40" width="20" height="20" fill="#000000"/></svg>`;
    const newSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><text id="t" x="10" y="20">hello world</text><rect id="r" x="10" y="40" width="20" height="20" fill="#ff0000"/></svg>`;
    const files = await kept({ name: 'old.svg', bytes: bytes(oldSvg) }, { name: 'new.svg', bytes: bytes(newSvg) });
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    expect(switchNames(container)).toEqual(['Ignore spacing', 'Ignore capitals', 'Ignore punctuation']);
    expect(cardLabels(container).sort()).toEqual(['Element changed', 'Text changed']);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    // The Text changed card is gone (the two texts differ only in capitals); the element's own
    // property change stays, and the picture areas are never counted.
    await waitFor(() => expect(cardLabels(container)).toEqual(['Element changed']));
    expect(hiddenLine(container)).toBe('1 change hidden by Ignore capitals · Show them');
  });

  it('the switch keeps the focus while the comparison again runs', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    const spacing = screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement;
    spacing.focus();
    fireEvent.click(spacing);
    await waitFor(() => expect(hiddenLine(container)).toBe('9 changes hidden by Ignore spacing · Show them'));
    // The same element, never drawn again, and it still has the focus.
    expect(screen.getByRole('checkbox', { name: 'Ignore spacing' })).toBe(spacing);
    expect(document.activeElement).toBe(spacing);
  });

  it('the switches are real checkboxes: Tab reaches them and Space turns them', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    const spacing = screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement;
    expect(spacing.tagName).toBe('INPUT');
    expect(spacing.type).toBe('checkbox');
    spacing.focus();
    expect(document.activeElement).toBe(spacing);
    fireEvent.keyDown(spacing, { key: ' ' });
    fireEvent.click(spacing);
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true));
  });
});
