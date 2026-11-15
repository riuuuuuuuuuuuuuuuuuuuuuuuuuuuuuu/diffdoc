// Screen tests for the Raw Changes tab (VIEW-4, Stage 8 Part E3, plan decision 1, SPEC decision 175):
// a plain table, one row per change, in list order, with real table markup; it shows exactly the
// changes the filters and the switches leave (a swap group as its separate rows); a row click or
// Enter jumps to the change and goes back to the view the user was on; it is there for documents
// only.
//
// Every result is the real engine's, on the answer key's own files.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { MESSAGES, cardWhere, compareFiles, type CompareOptions, type HiddenCounts, type InputFile, type RecompareRun } from '@diffdoc/engine';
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

const pair = (dir: string, ext: string): [InputFile, InputFile] => [
  { name: `old.${ext}`, bytes: new Uint8Array(readFileSync(`../../answer-key/pairs/${dir}/old.${ext}`)) },
  { name: `new.${ext}`, bytes: new Uint8Array(readFileSync(`../../answer-key/pairs/${dir}/new.${ext}`)) },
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

let text07Once: ReturnType<typeof kept> | undefined;
const text07 = () => (text07Once ??= kept(...pair('text-07-hundred-changes', 'txt')));

const tab = (id: string) => document.querySelector<HTMLButtonElement>(`#tab-${id}`);
const activeTab = () => document.querySelector('[role="tab"][aria-selected="true"]')!.textContent?.trim();
const rawRows = () => Array.from(document.querySelectorAll<HTMLTableRowElement>('.raw__table tbody tr'));
const rawOrder = () => rawRows().map((r) => Number(r.dataset.raw));
/** The cards of the list, in list order (also those inside a closed group). */
const listOrder = () => Array.from(document.querySelectorAll<HTMLElement>('.changes__list [data-change]')).map((b) => Number(b.dataset.change));
const current = () => {
  const el = document.querySelector<HTMLElement>('.changes__list [aria-current="true"]');
  return el ? Number(el.dataset.change) : undefined;
};
const toggle = (type: string) => document.querySelector<HTMLButtonElement>(`.filters__types .filter--${type.toLowerCase()}`)!;

describe('Raw Changes (VIEW-4, Stage 8 Part E3, decision 175)', () => {
  it('text-07: a real table, one row per change, equal to the list in order and content', async () => {
    const { shown, recompare } = await text07();
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(tab('raw')!);
    expect(activeTab()).toBe('Raw Changes');
    const table = document.querySelector('.raw table')!;
    expect(table.querySelector('thead')).not.toBeNull();
    expect(Array.from(table.querySelectorAll('thead th')).map((th) => [th.textContent, th.getAttribute('scope')])).toEqual(
      ['Change', 'Label', 'Location', 'Content', 'Old value', 'New value', 'Markers'].map((h) => [h, 'col']));
    expect(rawOrder()).toEqual(listOrder());
    expect(rawOrder()).toHaveLength(100);
    for (const row of rawRows()) {
      const card = shown.changes[Number(row.dataset.raw)]!;
      const cells = Array.from(row.cells).map((c) => c.textContent!.trim());
      const symbol = { Added: '+', Removed: '−', Modified: '~' }[card.type];
      expect(cells).toEqual([`${symbol} ${card.type}`, card.label, cardWhere(card), card.contentType,
        card.oldValue || '—', card.newValue || '—', card.markers?.join(', ') || '—']);
    }
    // The summary is the same as on every other tab.
    expect(document.querySelector('.summary')!.textContent).toBe('100 changes detected · 20 added · 20 removed · 60 modified');
  });

  it.each(['Added', 'Removed and Modified', 'Modified'])('text-07: the rows follow the filters (%s off)', async (name) => {
    const off = name.split(' and ');
    const { shown, recompare } = await text07();
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(tab('raw')!);
    for (const t of off) fireEvent.click(toggle(t));
    const want = shown.changes.flatMap((c, k) => (off.includes(c.type) ? [] : [k]));
    expect([...rawOrder()].sort((a, b) => a - b)).toEqual(want);
    expect(rawOrder()).toEqual(listOrder());
  });

  it('text-07: everything filtered off gives the safety line in the table too', async () => {
    const { shown, recompare } = await text07();
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(tab('raw')!);
    for (const t of ['Added', 'Removed', 'Modified']) fireEvent.click(toggle(t));
    expect(document.querySelector('.raw table')).toBeNull();
    const empty = document.querySelector('.raw__empty')!;
    expect(empty.textContent).toBe('No changes match the filters · Show all');
    expect(empty.querySelector('.nothing__icon')).toBeNull();
    expect(document.body.textContent).not.toContain(MESSAGES.noDifferences);
    fireEvent.click(empty.querySelector('button')!);
    expect(rawRows()).toHaveLength(100);
  });

  it('text-07: a row click jumps to the change and goes back to the view the user was on; Enter on a row does the same', async () => {
    const { shown, recompare } = await text07();
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    // From Redline.
    fireEvent.click(tab('redline')!);
    fireEvent.click(tab('raw')!);
    const pick = rawOrder()[37]!;
    fireEvent.click(rawRows()[37]!);
    expect(activeTab()).toBe('Redline');
    expect(current()).toBe(pick);
    expect(document.querySelector('.stepper__where')!.textContent).toBe(`Change ${pick + 1} of 100`);
    // From Side by Side, with Enter on a focused row.
    fireEvent.click(tab('side')!);
    fireEvent.click(tab('raw')!);
    // The current change is marked in the table too.
    expect(document.querySelector('.raw__row--current')!.getAttribute('data-raw')).toBe(String(pick));
    const row = rawRows()[5]!;
    expect(row.tabIndex).toBe(0);
    row.focus();
    fireEvent.keyDown(row, { key: 'Enter' });
    expect(activeTab()).toBe('Side by Side');
    expect(current()).toBe(Number(row.dataset.raw));
  });

  it('text-08: a swap group shows as its separate rows', async () => {
    const { shown } = await kept(...pair('text-08-repeated-swap', 'txt'));
    render(<Result shown={shown} onBack={() => {}} />);
    expect(document.querySelectorAll('.change-group__head')).toHaveLength(1);
    fireEvent.click(tab('raw')!);
    expect(rawOrder()).toEqual(shown.changes.map((_, k) => k));
    expect(rawRows().map((r) => r.cells[4]!.textContent)).toEqual(shown.changes.map((c) => c.oldValue));
  });

  it('text-10: the rows follow the switches', async () => {
    const { shown, recompare } = await kept(...pair('text-10-spacing-and-real-edit', 'txt'));
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(tab('raw')!);
    expect(rawRows()).toHaveLength(10);
    const spacing = Array.from(document.querySelectorAll('.ignore__switch')).find((l) => l.textContent === 'Ignore spacing')!.querySelector('input')!;
    fireEvent.click(spacing);
    await waitFor(() => expect(spacing.checked).toBe(true));
    expect(rawRows()).toHaveLength(1);
    expect(activeTab()).toBe('Raw Changes');
  });

  it('docx-20 and pdf-33 have the tab; an SVG and a picture do not', async () => {
    const docx = await kept(...pair('docx-20-repeated-swap', 'docx'));
    render(<Result shown={docx.shown} onBack={() => {}} />);
    expect(tab('raw')).not.toBeNull();
    fireEvent.click(tab('raw')!);
    expect(rawRows().map((r) => r.cells[1]!.textContent)).toEqual(['Header changed', 'Text changed', 'Table row changed']);
    cleanup();
    // Here the PDF has no page list (the page worker gives it on the site), so its tab row is the text
    // views; the full PDF row is checked in PdfPageViews.test.tsx.
    const pdf = await kept(...pair('pdf-33-repeated-swap', 'pdf'));
    render(<Result shown={pdf.shown} onBack={() => {}} />);
    expect(Array.from(document.querySelectorAll('[role="tab"]')).map((t) => t.textContent?.trim()).slice(0, 4))
      .toEqual(['Side by Side', 'Redline', 'Text View', 'Raw Changes']);
    fireEvent.click(tab('raw')!);
    expect(rawRows().map((r) => r.cells[2]!.textContent)).toEqual(['Page 1', 'Page 2', 'Page 3']);
    cleanup();
    const svg = await kept(...pair('svg-01-colour-changed', 'svg'));
    render(<Result shown={svg.shown} onBack={() => {}} />);
    expect(Array.from(document.querySelectorAll('[role="tab"]')).map((t) => t.textContent?.trim()))
      .toEqual(['Source', 'Side by Side', 'Overlay', 'Slider', 'Fade', 'Flicker']);
    expect(tab('raw')).toBeNull();
  });
});
