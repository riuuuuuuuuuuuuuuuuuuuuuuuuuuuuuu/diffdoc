// Screen tests for the filters (Stage 8 Part E1, plan decision 4, SPEC decision 173): the three type
// toggles and the Content menu, the summary that never follows a filter, the list, "Change N of M",
// Previous and Next that do, the "Showing N of M changes · Show all" line, the safety line when the
// filters hide every change, and the current change that moves when a filter hides it.
//
// Every result is the real engine's, on the answer key's own files. The worker is stood in for by the
// engine itself, as in IgnoreRow.test.tsx: the comparison again is the kept comparison with other options.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { MESSAGES, compareFiles, type ChangeCard, type CompareOptions, type HiddenCounts, type InputFile, type RecompareRun } from '@diffdoc/engine';
import { hiddenCounts, type Recompare } from '../../../packages/engine/src/compare.ts';
import { Result, nearestShown, type Shown } from './Result.tsx';

// comparer.ts starts the comparison worker, which has no place in a DOM test.
vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

afterEach(cleanup);

const pair = (dir: string, oldName: string, newName: string): [InputFile, InputFile] => [
  { name: oldName, bytes: readFileSync(`../../answer-key/pairs/${dir}/${oldName}`) },
  { name: newName, bytes: readFileSync(`../../answer-key/pairs/${dir}/${newName}`) },
];

/** The first comparison, and the comparison again from the files it kept (SPEC decision 170). */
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

/** text-07, compared once for the whole file: every test gets the same result and its own kept files. */
let text07Once: ReturnType<typeof kept> | undefined;
const text07 = () => (text07Once ??= kept(...pair('text-07-hundred-changes', 'old.txt', 'new.txt')));

/** The places of the cards in the change list (every card, also inside a closed group), in list order. */
const listed = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>('.changes__list [data-change]')).map((b) => Number(b.dataset.change));
const sorted = (xs: readonly number[]) => [...xs].sort((a, b) => a - b);
const summary = (container: HTMLElement) => container.querySelector('.summary')!.textContent;
const stepper = (container: HTMLElement) => container.querySelector('.stepper__where')?.textContent;
const showing = (container: HTMLElement) => container.querySelector('.filters__showing')?.textContent;
/** A type toggle. A selector, not a role query: role queries over a 100-card page are slow in jsdom. */
const toggle = (type: 'Added' | 'Removed' | 'Modified') => document.querySelector<HTMLButtonElement>(`.filters__types .filter--${type.toLowerCase()}`)!;
/** A switch of the Ignore row, by its name. */
const ignoreSwitch = (name: string) =>
  Array.from(document.querySelectorAll<HTMLLabelElement>('.ignore__switch')).find((l) => l.textContent === name)!.querySelector('input')!;
const current = (container: HTMLElement) => {
  const el = container.querySelector<HTMLElement>('.changes__list [aria-current="true"]');
  return el ? Number(el.dataset.change) : undefined;
};
/** The places of the cards of the given types, in order. */
const ofTypes = (changes: readonly ChangeCard[], types: readonly string[]) =>
  changes.flatMap((c, k) => (types.includes(c.type) ? [k] : []));

describe('the filters (Stage 8 Part E1, decision 173)', () => {
  it('text-07: the toggles and the Content menu show, all on, and the menu lists only this result\'s types with counts', async () => {
    const { shown, recompare } = await text07();
    const { container } = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    expect(summary(container)).toBe('100 changes detected · 20 added · 20 removed · 60 modified');
    for (const type of ['Added', 'Removed', 'Modified'] as const) expect(toggle(type).getAttribute('aria-pressed')).toBe('true');
    const menu = container.querySelector('.filters__menu')!;
    expect(Array.from(menu.querySelectorAll('.filters__check span')).map((s) => s.textContent)).toEqual(['Text (100)']);
    expect(within(menu as HTMLElement).getByRole('checkbox', { name: 'Text (100)' })).toHaveProperty('checked', true);
    // No filter is on: no "Showing" line.
    expect(showing(container)).toBeUndefined();
    // Placement (plan decision 12): the filters, then the Ignore row, then the list.
    const filters = container.querySelector('.filters')!;
    expect(filters.nextElementSibling!.classList.contains('ignore')).toBe(true);
    expect(sorted(listed(container))).toEqual(shown.changes.map((_, k) => k));
  });

  // Every subset of types turned off, except all three (the safety line, its own test). One test each,
  // so each stays well inside the test timeout.
  const TYPES = ['Added', 'Removed', 'Modified'] as const;
  it.each([1, 2, 3, 4, 5, 6].map((mask) => [TYPES.filter((_, k) => mask & (1 << k)).join(' and ')]))(
    'text-07: %s off gives the right list and count, and the summary never moves', async (name) => {
      const { shown, recompare } = await text07();
      const { container } = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
      const before = summary(container);
      const off = TYPES.filter((t) => name.split(' and ').includes(t));
      for (const t of off) fireEvent.click(toggle(t));
      const want = ofTypes(shown.changes, TYPES.filter((t) => !off.includes(t)));
      expect(sorted(listed(container))).toEqual(want);
      expect(stepper(container)).toBe(`${want.length} changes`);
      expect(showing(container)).toBe(`Showing ${want.length} of 100 changes · Show all`);
      expect(summary(container)).toBe(before);
      for (const t of TYPES) expect(toggle(t).getAttribute('aria-pressed')).toBe(String(!off.includes(t)));
      // Show all turns every filter back on.
      fireEvent.click(within(container.querySelector('.filters__showing') as HTMLElement).getByRole('button', { name: 'Show all' }));
      expect(sorted(listed(container))).toHaveLength(100);
      expect(showing(container)).toBeUndefined();
      expect(summary(container)).toBe(before);
    });

  it('text-07: Previous, Next, N and P walk only the changes the filters leave, and "Change N of M" counts them', async () => {
    const { shown, recompare } = await text07();
    const { container } = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(toggle('Modified'));
    const want = ofTypes(shown.changes, ['Added', 'Removed']);
    const seen: number[] = [];
    for (let k = 0; k < want.length; k++) {
      fireEvent.keyDown(window, { key: 'n' });
      seen.push(current(container)!);
      expect(stepper(container)).toBe(`Change ${k + 1} of ${want.length}`);
    }
    expect(seen).toEqual(want);
    // Next at the last is off; P goes back one shown change.
    expect(document.querySelector<HTMLButtonElement>('[aria-keyshortcuts="N"]')!).toHaveProperty('disabled', true);
    fireEvent.keyDown(window, { key: 'p' });
    expect(current(container)).toBe(want[want.length - 2]);
    fireEvent.click(document.querySelector<HTMLButtonElement>('[aria-keyshortcuts="P"]')!);
    expect(current(container)).toBe(want[want.length - 3]);
    expect(summary(container)).toBe('100 changes detected · 20 added · 20 removed · 60 modified');
  });

  it('text-07: a filter that hides the current change moves it to the nearest shown one', async () => {
    const { shown, recompare } = await text07();
    const { container } = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    const added = ofTypes(shown.changes, ['Added']);
    const pick = added[Math.floor(added.length / 2)]!;
    fireEvent.click(container.querySelector(`[data-change="${pick}"]`)!);
    expect(current(container)).toBe(pick);
    fireEvent.click(toggle('Added'));
    const left = ofTypes(shown.changes, ['Removed', 'Modified']);
    const want = nearestShown(left, pick)!;
    expect(Math.abs(want - pick)).toBe(Math.min(...left.map((k) => Math.abs(k - pick))));
    expect(current(container)).toBe(want);
    expect(stepper(container)).toBe(`Change ${left.indexOf(want) + 1} of ${left.length}`);
    // A filter that leaves the current change shown does not move it.
    fireEvent.click(toggle('Removed'));
    if (shown.changes[want]!.type === 'Modified') expect(current(container)).toBe(want);
  });

  it('nearestShown: the closest shown change, the later one on a tie, none when nothing is shown', () => {
    expect(nearestShown([1, 5, 9], 4)).toBe(5);
    expect(nearestShown([1, 5, 9], 3)).toBe(5);
    expect(nearestShown([1, 5, 9], 2)).toBe(1);
    expect(nearestShown([1, 9], 5)).toBe(9);
    expect(nearestShown([], 5)).toBeUndefined();
  });

  it('text-07: everything filtered off gives the safety line, with no tick and never "No differences found."', async () => {
    const { shown, recompare } = await text07();
    const { container } = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(container.querySelector('[data-change="0"]')!);
    for (const t of ['Added', 'Removed', 'Modified'] as const) fireEvent.click(toggle(t));
    const none = container.querySelector('.filters__none')!;
    expect(none.textContent).toBe('No changes match the filters · Show all');
    expect(container.querySelector('.nothing__icon')).toBeNull();
    expect(container.textContent).not.toContain(MESSAGES.noDifferences);
    expect(container.querySelector('.changes__list')).toBeNull();
    // No current change and no stepper: nothing is shown to step through.
    expect(container.querySelector('.stepper')).toBeNull();
    // Only one "Show all" (Stage 8 Part G, decision 178): the safety line's. The "Showing 0 of 100" line is left out.
    expect(showing(container)).toBeUndefined();
    expect(within(container.querySelector('.changes') as HTMLElement).getAllByRole('button', { name: 'Show all' })).toHaveLength(1);
    expect(summary(container)).toBe('100 changes detected · 20 added · 20 removed · 60 modified');
    // The filters stay on the screen, so they can be turned back on.
    expect(toggle('Added')).toBeTruthy();
    fireEvent.click(within(none as HTMLElement).getByRole('button', { name: 'Show all' }));
    expect(sorted(listed(container))).toHaveLength(100);
  });

  it('the Content menu: Enter and Space turn an entry, and the content filter hides its cards', async () => {
    const { shown, recompare } = await text07();
    const { container } = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    const text = within(container.querySelector('.filters__menu') as HTMLElement).getByRole('checkbox', { name: 'Text (100)' }) as HTMLInputElement;
    fireEvent.keyDown(text, { key: 'Enter' });
    expect(text.checked).toBe(false);
    expect(container.querySelector('.filters__none')).not.toBeNull();
    expect(showing(container)).toBeUndefined();
    fireEvent.click(text); // a click is what Space does on a checkbox
    expect(text.checked).toBe(true);
    expect(sorted(listed(container))).toHaveLength(100);
  });

  it('text-07: the filters reset to all on for a new comparison', async () => {
    const { shown, recompare } = await text07();
    const first = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(toggle('Added'));
    expect(toggle('Added').getAttribute('aria-pressed')).toBe('false');
    first.unmount();
    // A new comparison is a new result screen (App shows the upload screen between two results).
    const next = await kept(...pair('text-07-hundred-changes', 'old.txt', 'new.txt'));
    const { container } = render(<Result shown={next.shown} onBack={() => {}} recompare={next.recompare} />);
    expect(toggle('Added').getAttribute('aria-pressed')).toBe('true');
    expect(showing(container)).toBeUndefined();
    expect(sorted(listed(container))).toHaveLength(100);
  });

  it('text-07: the filters stay as they are across a comparison again from a switch, and the counts update', async () => {
    const { shown, recompare } = await text07();
    const { container } = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(toggle('Added'));
    const again = await recompare({ ignoreCapitals: true });
    if (again.kind !== 'recompared' || again.outcome.kind !== 'result') throw new Error('expected a result');
    const total = again.outcome.changes.length;
    const want = ofTypes(again.outcome.changes, ['Removed', 'Modified']);
    fireEvent.click(ignoreSwitch('Ignore capitals'));
    await waitFor(() => expect((ignoreSwitch('Ignore capitals') as HTMLInputElement).checked).toBe(true));
    expect(toggle('Added').getAttribute('aria-pressed')).toBe('false');
    expect(showing(container)).toBe(`Showing ${want.length} of ${total} changes · Show all`);
    expect(sorted(listed(container))).toEqual(want);
  });

  it('docx-21: a content type that goes away with a switch keeps its setting when it comes back', async () => {
    const { shown, recompare } = await kept(...pair('docx-21-formatting-only', 'old.docx', 'new.docx'));
    const { container } = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    const formatting = shown.changes.filter((c) => c.contentType === 'Formatting').length;
    expect(formatting).toBeGreaterThan(0);
    const entry = () => (container.querySelector('.filters__menu') ? within(container.querySelector('.filters__menu') as HTMLElement).queryByRole('checkbox', { name: `Formatting (${formatting})` }) : null) as HTMLInputElement | null;
    fireEvent.click(entry()!);
    expect(entry()!.checked).toBe(false);
    // Ignore formatting hides every Formatting changed card: the type leaves the menu.
    fireEvent.click(ignoreSwitch('Ignore formatting'));
    await waitFor(() => expect((ignoreSwitch('Ignore formatting') as HTMLInputElement).checked).toBe(true));
    expect(entry()).toBeNull();
    // Turned off again: the Formatting cards are back, and their entry is still off.
    fireEvent.click(ignoreSwitch('Ignore formatting'));
    await waitFor(() => expect((ignoreSwitch('Ignore formatting') as HTMLInputElement).checked).toBe(false));
    expect(entry()!.checked).toBe(false);
    // Every card of docx-21 is a Formatting changed card, so the filter hides them all: the safety line says so,
    // with the one "Show all" (decision 178).
    expect(shown.changes.every((c) => c.contentType === 'Formatting')).toBe(true);
    expect(container.querySelector('.filters__none')!.textContent).toBe('No changes match the filters · Show all');
    expect(showing(container)).toBeUndefined();
  });
});
