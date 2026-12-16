// Screen tests for Text View (VIEW-3, Stage 8 Part F, plan decision 1, SPEC decision 176): one column
// of the new file's plain wording, with the changed words marked as in Redline, the line or page
// numbers kept, a struck line with the first words in place of what only the old file has, table rows
// as lines of cells, headers and footers as lines, pictures left out. Every change can be jumped to;
// the current change stays when the tab changes; the filters only change which change is current;
// the places of a swap are all marked. Documents only.
//
// Every result is the real engine's, on the answer key's own files, with the views the worker
// would build for it.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { buildDocumentView, compareFiles, type CompareOptions, type DocumentModel, type HiddenCounts, type InputFile, type RecompareRun } from '@diffdoc/engine';
import { hiddenCounts, type Recompare } from '../../../packages/engine/src/compare.ts';
import { buildWordView } from '../../../packages/engine/src/view/word.ts';
import { Result, type Shown } from './Result.tsx';
import { preview } from './TextView.tsx';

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

afterEach(cleanup);

const pair = (dir: string, ext: string): [InputFile, InputFile] => [
  { name: `old.${ext}`, bytes: new Uint8Array(readFileSync(`../../answer-key/pairs/${dir}/old.${ext}`)) },
  { name: `new.${ext}`, bytes: new Uint8Array(readFileSync(`../../answer-key/pairs/${dir}/new.${ext}`)) },
];

const viewOf = (docs: [DocumentModel, DocumentModel] | undefined, changes: Shown['changes'], options: CompareOptions) => {
  if (!docs) return {};
  return { view: docs[0].format === 'docx' || docs[0].format === 'pdf' ? buildWordView(docs[0], docs[1], changes, options) : buildDocumentView(docs[0], docs[1], changes, options) };
};

/** The first comparison with its views, as the worker sends it, and the comparison again from the kept files. */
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

let text07Once: ReturnType<typeof kept> | undefined;
const text07 = () => (text07Once ??= kept(...pair('text-07-hundred-changes', 'txt')));

const tab = (id: string) => document.querySelector<HTMLButtonElement>(`#tab-${id}`)!;
const tabNames = () => Array.from(document.querySelectorAll('[role="tab"]')).map((t) => t.textContent?.trim());
const card = (k: number) => document.querySelector<HTMLButtonElement>(`.changes__list [data-change="${k}"]`)!;
const currentLines = () => Array.from(document.querySelectorAll<HTMLElement>('.text-view .para--current'));
const stepper = () => document.querySelector('.stepper__where')!.textContent;
const toggle = (type: string) => document.querySelector<HTMLButtonElement>(`.filters__types .filter--${type.toLowerCase()}`)!;

describe('Text View (VIEW-3, Stage 8 Part F, decision 176)', () => {
  // The comparison itself, on its own, so the tests below only draw and jump (none of them runs long under load).
  it('text-07: the real engine compares the 100 changes', async () => {
    const { shown } = await text07();
    expect(shown.changes).toHaveLength(100);
  });

  // The 100 changes in ten parts of 10, so no one test runs long.
  it.each([0, 10, 20, 30, 40, 50, 60, 70, 80, 90])('text-07: the tab is after Redline, and changes %i to the next 9 can each be jumped to and are marked', async (from) => {
    const { shown } = await text07();
    render(<Result shown={shown} onBack={() => {}} />);
    expect(tabNames()).toEqual(['Side by Side', 'Redline', 'Text View', 'Raw Changes']);
    fireEvent.click(tab('text'));
    expect(document.querySelector('.text-view')).not.toBeNull();
    shown.changes.slice(from, from + 10).forEach((c, j) => {
      const k = from + j;
      fireEvent.click(card(k));
      const lines = currentLines();
      expect(lines.length, `change ${k} (${c.label}) has a line`).toBeGreaterThan(0);
      const where = c.location.kind === 'line' ? c.location.line : -1;
      // The line the list jumps to: the old place for a removal, the new one otherwise (NAV-1). A
      // moved paragraph is marked at both of its places.
      const line = lines.find((l) => l.id === `${c.type === 'Removed' ? 'old' : 'new'}-${where}`)!;
      expect(line, `change ${k} (${c.label}) is marked on the line it jumps to`).toBeDefined();
      expect(lines.length).toBe(c.label === 'Paragraph moved' ? 2 : 1);
      const text = line.querySelector('.text-view__text')!;
      if (c.type === 'Removed') {
        expect(text.querySelector('del')?.textContent).toBe(`− removed (old line ${where}): ${preview(c.oldValue ?? '')}`);
      } else if (c.type === 'Added') {
        expect(text.querySelector('ins')?.textContent).toBe(c.newValue);
      } else if (c.label === 'Paragraph moved') {
        expect(text.querySelector('.ins--moved')).not.toBeNull();
        expect(text.querySelector('.para__tag')!.textContent).toMatch(/^Moved from Line \d+$/);
      } else {
        expect(text.querySelector('del, ins'), `change ${k} marks its words`).not.toBeNull();
      }
      expect(line.querySelector('.text-view__gutter')!.textContent).toBe(c.type === 'Removed' ? '' : String(where));
    });
    expect(document.querySelector('.text-view__absent')).toBeNull();
    // No formatting: no heading, bold or italic element in the view.
    expect(document.querySelector('.text-view :is(h1, h2, h3, h4, b, strong, i, em)')).toBeNull();
  });

  it('text-07: the old place of a moved paragraph is one line saying where it went, with its first words', async () => {
    const { shown } = await text07();
    render(<Result shown={shown} onBack={() => {}} />);
    fireEvent.click(tab('text'));
    const moved = Array.from(document.querySelectorAll('.text-view__line--gone')).map((l) => l.textContent!).filter((t) => t.startsWith('moved to'));
    expect(moved.length).toBe(shown.changes.filter((c) => c.label === 'Paragraph moved').length);
    for (const t of moved) expect(t).toMatch(/^moved to line \d+: .+/);
  });

  it('text-07: the current change stays when the tab changes', async () => {
    const { shown } = await text07();
    render(<Result shown={shown} onBack={() => {}} />);
    fireEvent.click(tab('text'));
    fireEvent.click(card(37));
    expect(stepper()).toBe('Change 38 of 100');
    const id = currentLines()[0]!.id;
    for (const t of ['redline', 'side', 'raw', 'text']) {
      fireEvent.click(tab(t));
      expect(stepper()).toBe('Change 38 of 100');
    }
    expect(currentLines()[0]!.id).toBe(id);
    // N and P in Text View walk the changes.
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(stepper()).toBe('Change 39 of 100');
    expect(currentLines().length).toBeGreaterThan(0);
  });

  it('text-07: the filters change only which change is current; Text View still draws every mark', async () => {
    const { shown } = await text07();
    render(<Result shown={shown} onBack={() => {}} />);
    fireEvent.click(tab('text'));
    const marks = () => document.querySelectorAll('.text-view del, .text-view ins').length;
    const before = marks();
    fireEvent.click(toggle('Modified'));
    expect(marks()).toBe(before);
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(stepper()).toBe('Change 1 of 40');
    const current = Number(document.querySelector('.changes__list [aria-current="true"]')!.getAttribute('data-change'));
    expect(shown.changes[current]!.type).not.toBe('Modified');
    expect(currentLines().length).toBeGreaterThan(0);
  });

  it('text-07: the view follows a switch, and the current line is still marked', async () => {
    const { shown, recompare } = await text07();
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(tab('text'));
    const capitals = Array.from(document.querySelectorAll('.ignore__switch')).find((l) => l.textContent === 'Ignore capitals')!.querySelector('input')!;
    fireEvent.click(capitals);
    await waitFor(() => expect(capitals.checked).toBe(true), { timeout: 10_000 });
    expect(document.querySelector('.text-view')).not.toBeNull();
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(currentLines().length).toBeGreaterThan(0);
  });

  it('text-08: the twelve places of the swap are all marked', async () => {
    const { shown } = await kept(...pair('text-08-repeated-swap', 'txt'));
    render(<Result shown={shown} onBack={() => {}} />);
    fireEvent.click(tab('text'));
    const swapLines = Array.from(document.querySelectorAll('.text-view__line')).filter((l) => l.querySelector('del')?.textContent === 'Q4' && l.querySelector('ins')?.textContent === 'Q1');
    expect(swapLines).toHaveLength(12);
  });

  it('docx-20: the header, the paragraph and the table row of the swap are lines, all marked, and each can be jumped to', async () => {
    const { shown } = await kept(...pair('docx-20-repeated-swap', 'docx'));
    render(<Result shown={shown} onBack={() => {}} />);
    fireEvent.click(tab('text'));
    const lines = Array.from(document.querySelectorAll<HTMLElement>('.text-view__line'));
    expect(lines.map((l) => l.querySelector('.text-view__text')!.textContent)).toEqual([
      'Header (runs throughout)Acme Corp | Q4Q1 report',
      'Quarterly report',
      'The Q4Q1 results are ahead of plan.',
      'Table 1',
      'Quarter | Units sold',
      'Q4Q1 | 1,400',
      'Q3 | 1,250',
      'Figures are rounded to the nearest unit.',
    ]);
    const marked = lines.filter((l) => l.querySelector('del')?.textContent === 'Q4' && l.querySelector('ins')?.textContent === 'Q1');
    expect(marked).toHaveLength(3);
    expect(lines[5]!.querySelector('.text-view__gutter')!.textContent).toBe('row 2');
    // Each place of the group can be jumped to: the row opens, and N walks them.
    for (let k = 0; k < 3; k++) {
      fireEvent.keyDown(document.body, { key: 'n' });
      expect(stepper()).toBe(`Change ${k + 1} of 3`);
      expect(currentLines()).toEqual([marked[k]]);
    }
  });

  it('pdf-33: the page numbers are kept, and the three places are marked', async () => {
    const { shown } = await kept(...pair('pdf-33-repeated-swap', 'pdf'));
    render(<Result shown={shown} onBack={() => {}} />);
    expect(tabNames().slice(0, 4)).toEqual(['Side by Side', 'Redline', 'Text View', 'Raw Changes']);
    fireEvent.click(tab('text'));
    const marked = Array.from(document.querySelectorAll<HTMLElement>('.text-view__line')).filter((l) => l.querySelector('del')?.textContent === 'Q4');
    expect(marked.map((l) => l.querySelector('.text-view__gutter')!.textContent)).toEqual(['p. 1', 'p. 2', 'p. 3']);
    for (let k = 0; k < 3; k++) {
      fireEvent.keyDown(document.body, { key: 'n' });
      expect(currentLines()).toEqual([marked[k]]);
    }
  });

  it('an SVG has no Text View', async () => {
    const { shown } = await kept(...pair('svg-01-colour-changed', 'svg'));
    render(<Result shown={shown} onBack={() => {}} />);
    expect(tabNames()).toEqual(['Source', 'Side by Side', 'Overlay', 'Slider', 'Fade', 'Flicker']);
    expect(document.querySelector('#tab-text')).toBeNull();
  });

  it('the first words of a removed paragraph are cut at about 60 characters with "…"', () => {
    expect(preview('Short line.')).toBe('Short line.');
    const long = 'The silver tower behind the square was painted again in the spring of that year.';
    const cut = preview(long);
    expect(cut.endsWith('…')).toBe(true);
    expect(cut.length).toBeLessThanOrEqual(61);
    expect(long.startsWith(cut.slice(0, -1))).toBe(true);
  });
});
