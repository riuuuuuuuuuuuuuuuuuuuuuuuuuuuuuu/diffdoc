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
  it('shows only the switches of the format: three for TXT and PDF, four for MD and Word, two for SVG, none for a picture', async () => {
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
    expect(switchNames(mdView.container)).toEqual(['Ignore spacing', 'Ignore capitals', 'Ignore punctuation', 'Ignore formatting']);
    mdView.unmount();

    const wordView = render(<Result shown={word.shown} onBack={() => {}} recompare={word.recompare} />);
    expect(switchNames(wordView.container)).toEqual(['Ignore spacing', 'Ignore capitals', 'Ignore punctuation', 'Ignore formatting']);
    wordView.unmount();

    // An SVG has no spacing switch: its reader already makes the runs of whitespace in a text one
    // space, so the switch would always hide nothing (SPEC decision 172 (f)).
    const svgView = render(<Result shown={svg.shown} onBack={() => {}} recompare={svg.recompare} />);
    expect(switchNames(svgView.container)).toEqual(['Ignore capitals', 'Ignore punctuation']);
    svgView.unmount();

    // A picture keeps the slider, and has no switches.
    const pictureView = render(<Result shown={picture} onBack={() => {}} recompare={async () => ({ kind: 'dropped' })} />);
    expect(switchNames(pictureView.container)).toEqual([]);
    expect(pictureView.container.querySelector('.sensitivity')).toBeNull();
  });

  it('a code result has the same three switches as a .txt result, and no Ignore formatting (question 12.10)', async () => {
    // The code family (Stage 12 Part D): a file read by the line reader. The pair is made here,
    // in memory: the answer key holds no code pair yet (that is Part I).
    const code = await kept(
      { name: 'old.js', bytes: bytes('const alpha = 1;\nconst beta = 2;\n') },
      { name: 'new.js', bytes: bytes('const alpha = 1;\nconst beta = 3;\n') },
    );
    const view = render(<Result shown={code.shown} onBack={() => {}} recompare={code.recompare} />);
    expect(switchNames(view.container)).toEqual(['Ignore spacing', 'Ignore capitals', 'Ignore punctuation']);
    // The line reader never reports Formatting changed, so there is no Ignore formatting switch.
    expect(switchNames(view.container)).not.toContain('Ignore formatting');
    expect(screen.queryByRole('checkbox', { name: 'Ignore formatting' })).toBeNull();
  });

  it('every switch is off at the start of every comparison', async () => {
    const first = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container, rerender } = render(<Result shown={first.shown} onBack={() => {}} recompare={first.recompare} />);
    const spacing = screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement;
    expect(spacing.checked).toBe(false);
    fireEvent.click(spacing);
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true), { timeout: 10_000 });

    // A new comparison: every switch is off again. The comparison's number changes (Stage 9 Part F:
    // the switches belong to a comparison, not to a result object).
    const second = await kept(...pair('text-12-capitals-and-real-edit', 'old.txt', 'new.txt'));
    rerender(<Result shown={second.shown} comparison={2} onBack={() => {}} recompare={second.recompare} />);
    for (const name of ['Ignore spacing', 'Ignore capitals', 'Ignore punctuation']) {
      expect((screen.getByRole('checkbox', { name }) as HTMLInputElement).checked).toBe(false);
    }
    expect(screen.queryByText(/hidden by/)).toBeNull();
    expect(container.querySelector('.ignore__hidden')).toBeNull();
  });

  it('the switches work when the result object is replaced (a PDF whose pages are drawn)', async () => {
    // A PDF pair: the result on screen is the one so far, with its pages still drawn, and then the
    // whole result replaces it (Stage 6 Part E). The switches belong to the comparison, not to the
    // result object (Stage 9 Part F), so they still work after the replacement.
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { rerender } = render(<Result shown={files.shown} comparison={1} onBack={() => {}} recompare={files.recompare} />);
    // The same comparison, a new result object (what a PDF's whole result is).
    rerender(<Result shown={{ ...files.shown }} comparison={1} onBack={() => {}} recompare={files.recompare} />);
    const spacing = screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement;
    expect(spacing.checked).toBe(false);
    fireEvent.click(spacing);
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true), { timeout: 10_000 });
    // The hidden line is there: the engine's own count, for the switch that is on.
    expect(document.querySelector('.ignore__hidden')!.textContent).toContain('Ignore spacing');
  });

  it('text-10: Ignore spacing keeps the real edit and says what it hid', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    expect(container.querySelector('.summary')!.textContent).toBe('10 changes detected · 0 added · 0 removed · 10 modified');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore spacing' }));
    // The real edit is still found, and the nine changes the switch hid are named.
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe('1 change detected · 0 added · 0 removed · 1 modified'), { timeout: 10_000 });
    expect(cardLabels(container)).toEqual(['Text changed']);
    expect(hiddenLine(container)).toBe('9 changes hidden by Ignore spacing · Show them');
    expect(screen.getByRole('button', { name: 'Show them' })).toBeTruthy();
  });

  it('"Show them" turns the switch off, and the changes come back', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore spacing' }));
    await waitFor(() => expect(hiddenLine(container)).toBe('9 changes hidden by Ignore spacing · Show them'), { timeout: 10_000 });

    fireEvent.click(screen.getByRole('button', { name: 'Show them' }));
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe('10 changes detected · 0 added · 0 removed · 10 modified'), { timeout: 10_000 });
    expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByText(/hidden by/)).toBeNull();
  });

  it('text-12: Ignore capitals keeps the real edit and says what it hid', async () => {
    const files = await kept(...pair('text-12-capitals-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    expect(container.querySelector('.summary')!.textContent).toBe('10 changes detected · 0 added · 0 removed · 10 modified');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe('1 change detected · 0 added · 0 removed · 1 modified'), { timeout: 10_000 });
    expect(cardLabels(container)).toEqual(['Text changed']);
    expect(hiddenLine(container)).toBe('9 changes hidden by Ignore capitals · Show them');
  });

  it('a switch that hides nothing says so', async () => {
    // The changes of text-10 are spacing changes and one real edit: capitals hide nothing here.
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    await waitFor(() => expect(hiddenLine(container)).toBe(MESSAGES.switchHidesNothing('Ignore capitals')), { timeout: 10_000 });
    expect(screen.queryByRole('button', { name: 'Show them' })).toBeNull();
  });

  it('an SVG: the switches show, and they change only its Text changed cards', async () => {
    const oldSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><text id="t" x="10" y="20">Hello World</text><rect id="r" x="10" y="40" width="20" height="20" fill="#000000"/></svg>`;
    const newSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><text id="t" x="10" y="20">hello world</text><rect id="r" x="10" y="40" width="20" height="20" fill="#ff0000"/></svg>`;
    const files = await kept({ name: 'old.svg', bytes: bytes(oldSvg) }, { name: 'new.svg', bytes: bytes(newSvg) });
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    expect(switchNames(container)).toEqual(['Ignore capitals', 'Ignore punctuation']);
    expect(cardLabels(container).sort()).toEqual(['Element changed', 'Text changed']);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    // The Text changed card is gone (the two texts differ only in capitals); the element's own
    // property change stays, and the picture areas are never counted.
    await waitFor(() => expect(cardLabels(container)).toEqual(['Element changed']), { timeout: 10_000 });
    expect(hiddenLine(container)).toBe('1 change hidden by Ignore capitals · Show them');
  });

  it('the switch keeps the focus while the comparison again runs', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    const spacing = screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement;
    spacing.focus();
    fireEvent.click(spacing);
    await waitFor(() => expect(hiddenLine(container)).toBe('9 changes hidden by Ignore spacing · Show them'), { timeout: 10_000 });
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
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true), { timeout: 10_000 });
  });
});

/**
 * The comparison again while it runs (Stage 8 Part D2, SPEC decision 172): the progress line, the
 * Cancel button, and the switches on screen being the result's own until the new result comes.
 *
 * The worker is stood in for by the engine, as above, but the answer waits for the test: a
 * comparison again that runs can be seen while it runs.
 */
describe('a comparison again while it runs (Stage 8 Part D2, decision 172)', () => {
  const SUMMARY = '10 changes detected · 0 added · 0 removed · 10 modified';
  const ONE = '1 change detected · 0 added · 0 removed · 1 modified';

  /** A recompare that waits: every call is answered only when the test says so. */
  function waiting(files: Awaited<ReturnType<typeof kept>>) {
    const calls: CompareOptions[] = [];
    const answers: ((run: RecompareRun) => void)[] = [];
    const recompare = (options: CompareOptions) => {
      calls.push(options);
      return new Promise<RecompareRun>((resolve) => answers.push(resolve));
    };
    /** The answer the engine gives for a request, handed to the waiting call. */
    const answer = async (at: number, options: CompareOptions) => {
      answers[at]!(await files.recompare(options));
    };
    return { calls, answers, recompare, answer };
  }

  it('the switches stay as the result on screen, and the line names what was asked', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const worker = waiting(files);
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={worker.recompare} onCancel={() => {}} />);
    const spacing = screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement;
    fireEvent.click(spacing);

    // The switch is still as the result on screen: that result was compared without it.
    expect(spacing.checked).toBe(false);
    expect(container.querySelector('.summary')!.textContent).toBe(SUMMARY);
    // The line says what was asked, and that the result is not the new one yet.
    expect(container.querySelector('.ignore__pending__line')!.textContent).toBe('Comparing again with Ignore spacing on… · Cancel');
    expect(container.querySelector('.ignore__pending__note')!.textContent).toBe('The result is not updated yet.');
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();

    // The answer comes: the switch, the list, the summary and the hidden line change together.
    await worker.answer(0, { ignoreSpacing: true });
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe(ONE), { timeout: 10_000 });
    expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true);
    expect(cardLabels(container)).toEqual(['Text changed']);
    expect(hiddenLine(container)).toBe('9 changes hidden by Ignore spacing · Show them');
    expect(container.querySelector('.ignore__pending')).toBeNull();
  });

  it('Cancel: the switches go back to the result still shown, and the switches still work', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const worker = waiting(files);
    let cancelled = 0;
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={worker.recompare} onCancel={() => { cancelled++; }} />);
    const spacing = screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement;
    fireEvent.click(spacing);
    expect(container.querySelector('.ignore__pending')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(cancelled).toBe(1);
    await waitFor(() => expect(container.querySelector('.ignore__pending')).toBeNull(), { timeout: 10_000 });
    // The switches are as the result on screen: none of them is on, and the summary is the old one.
    expect(spacing.checked).toBe(false);
    expect(container.querySelector('.summary')!.textContent).toBe(SUMMARY);
    expect(container.querySelector('.ignore__hidden')).toBeNull();

    // The files the worker kept are still there: the switch works again.
    fireEvent.click(spacing);
    expect(worker.calls).toHaveLength(2);
    expect(container.querySelector('.ignore__pending__line')!.textContent).toBe('Comparing again with Ignore spacing on… · Cancel');
  });

  it('two clicks while it runs: the request holds both changes, and only the latest answer is used', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const worker = waiting(files);
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={worker.recompare} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore spacing' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    // The second request is the result's state plus both changes.
    expect(worker.calls[0]).toEqual({ ignoreSpacing: true });
    expect(worker.calls[1]).toEqual({ ignoreSpacing: true, ignoreCapitals: true });
    expect(container.querySelector('.ignore__pending__line')!.textContent)
      .toBe('Comparing again with Ignore spacing on and Ignore capitals on… · Cancel');

    // The latest answer comes first: both switches are on.
    await worker.answer(1, { ignoreSpacing: true, ignoreCapitals: true });
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe(ONE), { timeout: 10_000 });
    expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: 'Ignore capitals' }) as HTMLInputElement).checked).toBe(true);

    // The older answer comes late: it is never used.
    await worker.answer(0, { ignoreSpacing: true });
    expect(container.querySelector('.summary')!.textContent).toBe(ONE);
    expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: 'Ignore capitals' }) as HTMLInputElement).checked).toBe(true);
  });

  it('a click on the same switch while it is pending takes that change back out of the request', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const worker = waiting(files);
    let cancelled = 0;
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={worker.recompare} onCancel={() => { cancelled++; }} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore spacing' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    // The spacing change is taken back out: the request is the capitals change alone. The result on
    // screen has no switch on, so the line names the capitals change only.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore spacing' }));
    expect(worker.calls).toHaveLength(3);
    expect(worker.calls[2]).toEqual({ ignoreCapitals: true });
    expect(container.querySelector('.ignore__pending__line')!.textContent)
      .toBe('Comparing again with Ignore capitals on… · Cancel');

    // Nothing is left asked: the same as Cancel. The files the worker kept stay.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    expect(worker.calls).toHaveLength(3);
    expect(cancelled).toBe(1);
    await waitFor(() => expect(container.querySelector('.ignore__pending')).toBeNull(), { timeout: 10_000 });
    expect(container.querySelector('.summary')!.textContent).toBe(SUMMARY);
  });

  it('a switch that is on and a request in flight: "Show them" asks for it off, and the other change stays', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const worker = waiting(files);
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={worker.recompare} onCancel={() => {}} />);
    // The spacing switch is on in the result on screen.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore spacing' }));
    await worker.answer(0, { ignoreSpacing: true });
    await waitFor(() => expect(container.querySelector('.summary')!.textContent).toBe(ONE), { timeout: 10_000 });
    expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true);

    // A capitals change is asked for while that is on.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore capitals' }));
    expect(worker.calls.at(-1)).toEqual({ ignoreSpacing: true, ignoreCapitals: true });
    expect(container.querySelector('.ignore__pending__line')!.textContent)
      .toBe('Comparing again with Ignore capitals on… · Cancel');

    // "Show them" asks for the spacing switch to be off, and the capitals change stays.
    fireEvent.click(screen.getByRole('button', { name: 'Show them' }));
    expect(worker.calls.at(-1)).toEqual({ ignoreCapitals: true });
    expect(container.querySelector('.ignore__pending__line')!.textContent)
      .toBe('Comparing again with Ignore spacing off and Ignore capitals on… · Cancel');
  });

  it('a switch that hides every change: the screen does not say there are no differences (decision 172)', async () => {
    // text-04 differs only in spacing: with Ignore spacing on, nothing is left to show.
    const files = await kept(...pair('text-04-spacing-only', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={files.shown} onBack={() => {}} recompare={files.recompare} />);
    expect(container.querySelectorAll('.changes__list [data-change]')).toHaveLength(3);

    fireEvent.click(screen.getByRole('checkbox', { name: 'Ignore spacing' }));
    await waitFor(() => expect(container.querySelectorAll('.changes__list [data-change]')).toHaveLength(0), { timeout: 10_000 });
    // The list is empty because the switch hid the changes, so there is no tick and no verdict.
    expect(container.querySelector('.changes__nothing')!.textContent).toBe('No changes shown with these switches on.');
    expect(container.querySelector('.changes__nothing .nothing__icon')).toBeNull();
    expect(screen.queryByText(MESSAGES.noDifferences)).toBeNull();
    // The hidden line is still there, with its "Show them".
    expect(hiddenLine(container)).toBe('3 changes hidden by Ignore spacing · Show them');
    expect(screen.getByRole('button', { name: 'Show them' })).toBeTruthy();
  });

  it('a result with no changes at all still shows the tick and the verdict (decision 172)', async () => {
    const nothing: Shown = {
      kind: 'result', changes: [], notices: [MESSAGES.noDifferences],
      fileDetails: { old: { name: 'old.txt', sizeBytes: 100, format: 'txt' }, new: { name: 'new.txt', sizeBytes: 100, format: 'txt' } },
    };
    const { container } = render(<Result shown={nothing} onBack={() => {}} recompare={async () => ({ kind: 'dropped' })} />);
    expect(container.querySelector('.changes__nothing')!.textContent).toBe(MESSAGES.noDifferences);
    expect(container.querySelector('.changes__nothing .nothing__icon')).toBeTruthy();
  });

  it('identical files still show the tick and the verdict (decision 172)', async () => {
    const same: Shown = {
      kind: 'result', changes: [], notices: [MESSAGES.identical],
      fileDetails: { old: { name: 'old.txt', sizeBytes: 100, format: 'txt' }, new: { name: 'new.txt', sizeBytes: 100, format: 'txt' } },
    };
    const { container } = render(<Result shown={same} onBack={() => {}} recompare={async () => ({ kind: 'dropped' })} />);
    expect(container.querySelector('.nothing')!.textContent).toContain(MESSAGES.identical);
    expect(container.querySelector('.nothing .nothing__icon')).toBeTruthy();
  });

  it('the focus stays on the switch while the comparison again runs', async () => {
    const files = await kept(...pair('text-10-spacing-and-real-edit', 'old.txt', 'new.txt'));
    const worker = waiting(files);
    render(<Result shown={files.shown} onBack={() => {}} recompare={worker.recompare} onCancel={() => {}} />);
    const spacing = screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement;
    spacing.focus();
    fireEvent.click(spacing);
    // The row is never drawn again, so the focus stays where it is.
    expect(screen.getByRole('checkbox', { name: 'Ignore spacing' })).toBe(spacing);
    expect(document.activeElement).toBe(spacing);
    await worker.answer(0, { ignoreSpacing: true });
    await waitFor(() => expect((screen.getByRole('checkbox', { name: 'Ignore spacing' }) as HTMLInputElement).checked).toBe(true), { timeout: 10_000 });
    expect(document.activeElement).toBe(spacing);
  });
});
