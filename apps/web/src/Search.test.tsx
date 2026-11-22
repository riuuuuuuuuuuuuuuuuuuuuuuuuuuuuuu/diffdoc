// Screen tests for the search box (NAV-4, Stage 8 Part F, plan decision 9, SPEC decision 177): plain
// text, not case-sensitive; it finds the changes (label, location, values, words, cells, a Page added
// card's page text) and the places in the text of both files (headers and footers too); the list shows
// what the search and the filters both leave, and the summary never moves; nothing matching gives a
// safety line, never "No differences found."; Enter and Shift+Enter walk the places and Esc clears;
// typing "n" or "p" in the box never moves the current change.
//
// Every result is the real engine's, on the answer key's own files, with the views the worker
// would build for it.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { MESSAGES, buildDocumentView, compareFiles, type CompareOptions, type DocumentModel, type HiddenCounts, type InputFile, type RecompareRun } from '@diffdoc/engine';
import { hiddenCounts, type Recompare } from '../../../packages/engine/src/compare.ts';
import { buildWordView } from '../../../packages/engine/src/view/word.ts';
import { Result, type Shown } from './Result.tsx';

vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));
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

afterEach(() => { cleanup(); vi.useRealTimers(); });

const dirOf = (dir: string) => `../../answer-key/pairs/${dir}`;
const pair = (dir: string, ext: string): [InputFile, InputFile] => [
  { name: `old.${ext}`, bytes: new Uint8Array(readFileSync(`${dirOf(dir)}/old.${ext}`)) },
  { name: `new.${ext}`, bytes: new Uint8Array(readFileSync(`${dirOf(dir)}/new.${ext}`)) },
];

const viewOf = (docs: [DocumentModel, DocumentModel] | undefined, changes: Shown['changes'], options: CompareOptions) => {
  if (!docs) return {};
  return { view: docs[0].format === 'docx' || docs[0].format === 'pdf' ? buildWordView(docs[0], docs[1], changes, options) : buildDocumentView(docs[0], docs[1], changes, options) };
};

async function kept(oldFile: InputFile, newFile: InputFile): Promise<{ shown: Shown; recompare: (options: CompareOptions) => Promise<RecompareRun> }> {
  let again: Recompare | undefined;
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(oldFile, newFile, {}, { onRecompare: (r) => { again = r; }, onDocuments: (a, b) => { docs = [a, b]; } });
  if (outcome.kind !== 'result') throw new Error(`expected a result, got a refusal: ${outcome.message}`);
  const keptFiles = again;
  return {
    shown: { ...outcome, ...viewOf(docs, outcome.changes, {}) },
    recompare: async (options) => {
      let redocs: [DocumentModel, DocumentModel] | undefined;
      const result = await keptFiles!(options, { onDocuments: (a, b) => { redocs = [a, b]; } });
      if (result.kind !== 'result') return { kind: 'recompared', outcome: result, hidden: {} };
      const hidden: HiddenCounts = await hiddenCounts(keptFiles!, options, result.changes.length);
      return { kind: 'recompared', outcome: { ...result, ...viewOf(redocs, result.changes, options) }, hidden };
    },
  };
}

const once = new Map<string, ReturnType<typeof kept>>();
const load = (dir: string, ext: string) => { if (!once.has(dir)) once.set(dir, kept(...pair(dir, ext))); return once.get(dir)!; };

const box = () => document.querySelector<HTMLInputElement>('.search input')!;
const search = (text: string) => fireEvent.change(box(), { target: { value: text } });
const status = () => document.querySelector('.search__status')!.textContent;
const listed = () => Array.from(document.querySelectorAll<HTMLElement>('.changes__list [data-change]')).map((b) => Number(b.dataset.change));
const marks = () => Array.from(document.querySelectorAll<HTMLElement>('#view-panel mark.hit'));
const summary = () => document.querySelector('.summary')!.textContent;
const stepper = () => document.querySelector('.stepper__where')?.textContent;
const tab = (id: string) => document.querySelector<HTMLButtonElement>(`#tab-${id}`)!;
const activeTab = () => document.querySelector('[role="tab"][aria-selected="true"]')!.textContent?.trim();
const toggle = (type: string) => document.querySelector<HTMLButtonElement>(`.filters__types .filter--${type.toLowerCase()}`)!;
/** How often a text is in both files, not case-sensitive: the places in the text of a TXT pair. */
const inFiles = (dir: string, ext: string, text: string) => ['old', 'new']
  .map((side) => readFileSync(`${dirOf(dir)}/${side}.${ext}`, 'utf8').toLowerCase().split(text.toLowerCase()).length - 1)
  .reduce((a, b) => a + b, 0);

describe('the search (NAV-4, Stage 8 Part F, decision 177)', () => {
  it('the line on the screen has the count at once, and the live region says it once the typing has stopped (Stage 11 Part F, decision 201)', async () => {
    const { shown } = await load('text-08-repeated-swap', 'txt');
    vi.useFakeTimers();
    render(<Result shown={shown} onBack={() => {}} />);
    const said = () => document.querySelector('.search [role=status]')!.textContent;
    expect(status()).toBe('');
    expect(said()).toBe('');
    search('q1');
    // The line on the screen is at once; the live region has not said anything yet.
    expect(status()).not.toBe('');
    expect(said()).toBe('');
    // A second keypress does not make the live region say anything either.
    search('q');
    expect(said()).toBe('');
    search('q1');
    expect(said()).toBe('');
    // After the typing has stopped, the live region says the count once.
    await act(async () => { vi.advanceTimersByTime(800); });
    expect(said()).toBe(status());
    expect(said()).not.toBe('');
    vi.useRealTimers();
  });

  it('is one labelled box above the filters, the Ignore row and the list', async () => {
    const { shown, recompare } = await load('text-08-repeated-swap', 'txt');
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    const column = document.querySelector('.changes')!;
    const order = Array.from(column.children).map((e) => e.className.split(' ')[0]);
    expect(order.indexOf('search')).toBeLessThan(order.indexOf('filters'));
    expect(order.indexOf('filters')).toBeLessThan(order.indexOf('ignore'));
    expect(box().closest('label')!.textContent).toContain(MESSAGES.searchLabel);
  });

  it('text-08: "Q1" finds the twelve changes and every place in the text, and the summary does not move', async () => {
    const { shown } = await load('text-08-repeated-swap', 'txt');
    render(<Result shown={shown} onBack={() => {}} />);
    const before = summary();
    search('q1'); // not case-sensitive
    const places = inFiles('text-08-repeated-swap', 'txt', 'Q1');
    expect(places).toBeGreaterThanOrEqual(12);
    expect(status()).toBe(`12 changes · ${places} places in the text`);
    expect(listed()).toHaveLength(12);
    expect(summary()).toBe(before);
    // Side by Side draws both files, so it marks every place.
    expect(marks()).toHaveLength(places);
    expect(marks().every((m) => m.textContent === 'Q1')).toBe(true);
  });

  it('pdf-04: a word only on the added page finds the Page added card and its places', async () => {
    const { shown } = await load('pdf-04-page-added', 'pdf');
    render(<Result shown={shown} onBack={() => {}} />);
    search('temperatures');
    const pageCard = shown.changes.findIndex((c) => c.label === 'Page added');
    expect(pageCard).toBeGreaterThanOrEqual(0);
    expect(listed()).toEqual([pageCard]);
    expect(status()).toMatch(/^1 change · [1-9]\d* places? in the text$/);
    expect(marks().length).toBeGreaterThan(0);
  });

  it('pdf-03: a word inside a two-column PDF\'s text finds its change and its places', async () => {
    const { shown } = await load('pdf-03-two-columns', 'pdf');
    render(<Result shown={shown} onBack={() => {}} />);
    search('millimetres');
    const want = shown.changes.flatMap((c, k) => (c.newValue?.includes('millimetres') ? [k] : []));
    expect(want.length).toBeGreaterThan(0);
    expect(listed()).toEqual(want);
    expect(marks().length).toBe(Number(/· (\d+) place/.exec(status()!)![1]));
  });

  it('docx-20: the header text finds the Header changed card and the header places', async () => {
    const { shown } = await load('docx-20-repeated-swap', 'docx');
    render(<Result shown={shown} onBack={() => {}} />);
    search('Acme Corp');
    expect(listed().map((k) => shown.changes[k]!.label)).toEqual(['Header changed']);
    expect(status()).toBe('1 change · 2 places in the text');
    expect(marks()).toHaveLength(2);
    expect(marks().every((m) => m.closest('.band'))).toBe(true);
    fireEvent.click(tab('text'));
    expect(marks()).toHaveLength(1);
    expect(marks()[0]!.closest('.text-view__line--band')).not.toBeNull();
  });

  it('text-07: the search and the filters both apply, and the summary does not move', async () => {
    const { shown } = await load('text-07-hundred-changes', 'txt');
    render(<Result shown={shown} onBack={() => {}} />);
    const before = summary();
    search('the');
    const found = listed();
    expect(found.length).toBeGreaterThan(0);
    fireEvent.click(toggle('Modified'));
    expect(listed()).toEqual(found.filter((k) => shown.changes[k]!.type !== 'Modified'));
    expect(summary()).toBe(before);
  });

  it('nothing matching gives the safety line: no tick, never "No differences found."', async () => {
    const { shown } = await load('text-08-repeated-swap', 'txt');
    render(<Result shown={shown} onBack={() => {}} />);
    const before = summary();
    search('xyzzy');
    const line = document.querySelector('.changes .search__none')!;
    expect(line.textContent).toBe('Nothing matches “xyzzy” · Clear');
    expect(document.querySelector('.changes .nothing__icon')).toBeNull();
    expect(document.body.textContent).not.toContain(MESSAGES.noDifferences);
    expect(stepper()).toBeUndefined();
    expect(summary()).toBe(before);
    fireEvent.click(line.querySelector('button')!);
    expect(box().value).toBe('');
    expect(listed()).toHaveLength(12);
  });

  it('a match only in the text, in no change, says so plainly', async () => {
    const { shown } = await load('text-08-repeated-swap', 'txt');
    render(<Result shown={shown} onBack={() => {}} />);
    search('appendix');
    expect(document.querySelector('.changes .search__none')!.textContent)
      .toBe('No change matches “appendix”. It is in 2 places in the text: Enter goes to them. · Clear');
    expect(document.querySelector('.changes .nothing__icon')).toBeNull();
    expect(status()).toBe('0 changes · 2 places in the text');
    // Raw Changes says the same.
    fireEvent.click(tab('raw'));
    expect(document.querySelector('.raw__empty')!.textContent).toContain('No change matches “appendix”');
  });

  it('typing "n" and "p" in the box never moves the current change', async () => {
    const { shown } = await load('text-08-repeated-swap', 'txt');
    render(<Result shown={shown} onBack={() => {}} />);
    fireEvent.keyDown(document.body, { key: 'n' });
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(stepper()).toBe('Change 2 of 12');
    box().focus();
    // Every N and P key goes to the box, and the box keeps the change in the list ("budget" is in all twelve).
    search('budget');
    for (const key of ['n', 'p', 'N', 'P', 'n', 'p']) fireEvent.keyDown(box(), { key });
    expect(stepper()).toBe('Change 2 of 12');
    // Typed into the box, they are the search text and nothing else.
    for (const key of ['n', 'p']) fireEvent.change(box(), { target: { value: `budget ${key}` } });
    expect(box().value).toBe('budget p');
    // "budget p" hid every change for a moment; "budget" shows it again, and the same current change
    // comes back (Stage 8 Part G, decision 178). Out of the box, N moves on from it.
    search('budget');
    expect(stepper()).toBe('Change 2 of 12');
    box().blur();
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(stepper()).toBe('Change 3 of 12');
  });

  it('Enter and Shift+Enter walk the places, and Esc clears the box', async () => {
    const { shown } = await load('text-08-repeated-swap', 'txt');
    render(<Result shown={shown} onBack={() => {}} />);
    search('Q1');
    const currentMark = () => marks().findIndex((m) => m.classList.contains('hit--current'));
    expect(currentMark()).toBe(-1);
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(currentMark()).toBe(0);
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(currentMark()).toBe(1);
    fireEvent.keyDown(box(), { key: 'Enter', shiftKey: true });
    expect(currentMark()).toBe(0);
    fireEvent.keyDown(box(), { key: 'Enter', shiftKey: true });
    expect(currentMark()).toBe(marks().length - 1);
    // From Raw Changes, Enter opens the text view and goes to the first place.
    fireEvent.click(tab('raw'));
    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(activeTab()).toBe('Side by Side');
    await waitFor(() => expect(currentMark()).toBe(0));
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(box().value).toBe('');
    expect(marks()).toHaveLength(0);
    expect(document.querySelector('.search__status')!.textContent).toBe('');
  });

  it('a comparison again keeps the search; a new comparison clears it', async () => {
    const first = await kept(...pair('text-07-hundred-changes', 'txt'));
    const view = render(<Result shown={first.shown} onBack={() => {}} recompare={first.recompare} />);
    search('the');
    const capitals = Array.from(document.querySelectorAll('.ignore__switch')).find((l) => l.textContent === 'Ignore capitals')!.querySelector('input')!;
    fireEvent.click(capitals);
    await waitFor(() => expect(capitals.checked).toBe(true));
    expect(box().value).toBe('the');
    view.unmount();
    // A new comparison is a new result screen (App shows the upload screen between two results).
    const next = await kept(...pair('text-07-hundred-changes', 'txt'));
    render(<Result shown={next.shown} onBack={() => {}} recompare={next.recompare} />);
    expect(box().value).toBe('');
  });

  it('an image result has the box too, over its cards', async () => {
    const { shown } = await load('img-02-several-areas-edited', 'png');
    render(<Result shown={shown} onBack={() => {}} />);
    expect(box()).not.toBeNull();
    search('area');
    expect(status()).toBe(`${shown.changes.filter((c) => c.label.startsWith('Area')).length} changes`);
  });
});
