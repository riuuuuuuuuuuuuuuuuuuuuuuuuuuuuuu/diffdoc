// Screen tests for the four open fixes of Stage 8 Part G (SPEC decision 178):
// 1. Previous, Next, N, P, "Change N of M" and Raw Changes all follow the order the list shows (a
//    group's cards together), not the engine's order (text-11, a scattered swap group).
// 2. Only one "Show all" when the filters hide everything.
// 3. A current change hidden for a moment by the search or a filter comes back when it is shown again,
//    unless the user picked or stepped to another change meanwhile ("budget n" on text-08).
// 4. A change of spacing is visible: the changed spaces are drawn as signs, and a line whose only
//    change is spacing has the tag "Spacing changed", in Side by Side, Redline and Text View (text-10).
//
// Every result is the real engine's, on the answer key's own files, with the views the worker
// would build for it.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { MESSAGES, buildDocumentView, compareFiles, type DocumentModel, type InputFile } from '@diffdoc/engine';
import { Result, listOrder, listRows, type Shown } from './Result.tsx';

vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

afterEach(cleanup);

const file = (dir: string, side: string): InputFile => ({ name: `${side}.txt`, bytes: new Uint8Array(readFileSync(`../../answer-key/pairs/${dir}/${side}.txt`)) });
const cache = new Map<string, Promise<Shown>>();
const load = (dir: string) => {
  if (!cache.has(dir)) {
    cache.set(dir, (async () => {
      let docs: [DocumentModel, DocumentModel] | undefined;
      const outcome = await compareFiles(file(dir, 'old'), file(dir, 'new'), {}, { onDocuments: (a, b) => { docs = [a, b]; } });
      if (outcome.kind !== 'result') throw new Error('expected a result');
      return { ...outcome, view: buildDocumentView(docs![0], docs![1], outcome.changes, {}) };
    })());
  }
  return cache.get(dir)!;
};

const current = () => {
  const el = document.querySelector<HTMLElement>('.changes [aria-current="true"][data-change]');
  return el ? Number(el.dataset.change) : undefined;
};
const stepper = () => document.querySelector('.stepper__where')?.textContent;
const key = (k: string) => fireEvent.keyDown(document.body, { key: k });
const tab = (id: string) => fireEvent.click(document.querySelector(`#tab-${id}`)!);
const box = () => document.querySelector<HTMLInputElement>('.search input')!;
const search = (text: string) => fireEvent.change(box(), { target: { value: text } });
const toggle = (type: string) => fireEvent.click(document.querySelector(`.filters__types .filter--${type.toLowerCase()}`)!);

describe('fix 1: Previous and Next follow the list order (decision 178)', () => {
  it('text-11: N goes down the list one by one, P comes back, and Raw Changes has the same order', async () => {
    const shown = await load('text-11-lookalike-swaps');
    const order = listOrder(listRows(shown.changes));
    // The swap group is scattered, so the list order is not the engine's order: the test means something.
    expect(order).not.toEqual(shown.changes.map((_, k) => k));
    render(<Result shown={shown} onBack={() => {}} />);
    // The list itself shows the cards in this order (a group's cards inside its row).
    expect(Array.from(document.querySelectorAll<HTMLElement>('.changes__list [data-change]')).map((b) => Number(b.dataset.change))).toEqual(order);
    const seen: number[] = [];
    for (let k = 0; k < order.length; k++) {
      key('n');
      seen.push(current()!);
      expect(stepper()).toBe(`Change ${k + 1} of ${order.length}`);
    }
    expect(seen).toEqual(order);
    for (let k = order.length - 2; k >= 0; k--) {
      fireEvent.click(document.querySelector('[aria-keyshortcuts="P"]')!);
      expect(current()).toBe(order[k]);
      expect(stepper()).toBe(`Change ${k + 1} of ${order.length}`);
    }
    tab('raw');
    expect(Array.from(document.querySelectorAll<HTMLElement>('tr[data-raw]')).map((r) => Number(r.dataset.raw))).toEqual(order);
    // A row picked in Raw Changes counts in the same order.
    fireEvent.click(document.querySelector(`tr[data-raw="${order[3]}"]`)!);
    expect(stepper()).toBe(`Change 4 of ${order.length}`);
  });
});

describe('fix 2: one "Show all" when the filters hide everything (decision 178)', () => {
  it('text-08: the safety line keeps its "Show all"; the "Showing 0 of N" line is not shown', async () => {
    render(<Result shown={await load('text-08-repeated-swap')} onBack={() => {}} />);
    toggle('Modified');
    const column = document.querySelector('.changes') as HTMLElement;
    expect(column.querySelector('.filters__none')!.textContent).toBe(MESSAGES.noChangesMatchFilters + ' · Show all');
    expect(column.querySelector('.filters__showing')).toBeNull();
    expect(within(column).getAllByRole('button', { name: 'Show all' })).toHaveLength(1);
    // With a change shown, the "Showing" line is back: the filters are still on.
    fireEvent.click(within(column).getByRole('button', { name: 'Show all' }));
    toggle('Added');
    expect(column.querySelector('.filters__showing')!.textContent).toBe('Showing 12 of 12 changes · Show all');
  });
});

describe('fix 3: a current change hidden for a moment comes back (decision 178)', () => {
  it('text-08: typing "budget n" hides every change; "budget" (or clearing) brings the same current change back', async () => {
    render(<Result shown={await load('text-08-repeated-swap')} onBack={() => {}} />);
    key('n'); key('n'); key('n');
    expect(stepper()).toBe('Change 3 of 12');
    const was = current();
    box().focus();
    for (const typed of ['b', 'bu', 'budget', 'budget ', 'budget n']) search(typed);
    expect(current()).toBeUndefined();
    expect(document.querySelector('.changes .search__none')).not.toBeNull();
    search('budget ');
    expect(current()).toBe(was);
    expect(stepper()).toBe('Change 3 of 12');
    // Again, and this time the box is cleared with Esc.
    search('budget n');
    expect(current()).toBeUndefined();
    fireEvent.keyDown(box(), { key: 'Escape' });
    expect(current()).toBe(was);
    expect(stepper()).toBe('Change 3 of 12');
  });

  it('text-07: a search that moves the current change to the nearest shown one gives it back when cleared', async () => {
    const shown = await load('text-07-hundred-changes');
    render(<Result shown={shown} onBack={() => {}} />);
    fireEvent.click(document.querySelector('[data-change="40"]')!);
    // A word in some changes but not in change 40.
    const word = 'the';
    const card40 = JSON.stringify(shown.changes[40]).toLowerCase();
    const query = card40.includes(word) ? 'zz-not-in-40' : word;
    search(query);
    if (document.querySelector('.changes__list')) expect(current()).not.toBe(40);
    search('');
    expect(current()).toBe(40);
  });

  it('text-07: the same for a filter, and Show all brings it back too', async () => {
    const shown = await load('text-07-hundred-changes');
    render(<Result shown={shown} onBack={() => {}} />);
    const added = shown.changes.findIndex((c) => c.type === 'Added');
    fireEvent.click(document.querySelector(`[data-change="${added}"]`)!);
    toggle('Added');
    expect(current()).not.toBe(added);
    expect(shown.changes[current()!]!.type).not.toBe('Added');
    toggle('Added');
    expect(current()).toBe(added);
    // Show all brings it back as well.
    toggle('Added');
    fireEvent.click(within(document.querySelector('.filters__showing') as HTMLElement).getByRole('button', { name: 'Show all' }));
    expect(current()).toBe(added);
  });

  it('text-07: a change the user picks or steps to meanwhile wins', async () => {
    const shown = await load('text-07-hundred-changes');
    render(<Result shown={shown} onBack={() => {}} />);
    const added = shown.changes.findIndex((c) => c.type === 'Added');
    fireEvent.click(document.querySelector(`[data-change="${added}"]`)!);
    toggle('Added');
    key('n'); // the user steps on
    const stepped = current();
    expect(stepped).not.toBe(added);
    toggle('Added');
    expect(current()).toBe(stepped);
    // And a card picked meanwhile wins too.
    toggle('Added');
    const other = shown.changes.findIndex((c, k) => c.type === 'Modified' && k !== stepped);
    fireEvent.click(document.querySelector(`[data-change="${other}"]`)!);
    toggle('Added');
    expect(current()).toBe(other);
  });
});

describe('fix 4: a change of spacing is visible (decision 178)', () => {
  it('text-10: every spacing card shows its signs and the tag "Spacing changed" in Side by Side, Redline and Text View', async () => {
    const shown = await load('text-10-spacing-and-real-edit');
    render(<Result shown={shown} onBack={() => {}} />);
    const spacing = shown.changes.map((c, k) => [c, k] as const).filter(([c]) => c.location.kind === 'line' && c.location.line !== 9);
    expect(spacing).toHaveLength(9);
    for (const view of ['side', 'redline', 'text']) {
      tab(view);
      for (const [card, k] of spacing) {
        fireEvent.click(document.querySelector(`.changes__list [data-change="${k}"]`)!);
        const line = card.location.kind === 'line' ? card.location.line : 0;
        const els = Array.from(document.querySelectorAll<HTMLElement>(`#view-panel [id$="-${line}"]`));
        expect(els.length, `${view}, line ${line}`).toBeGreaterThan(0);
        for (const el of els) {
          expect(el.classList.contains('para--current'), `${view}, line ${line} is current`).toBe(true);
          // The tag, as words: never colour alone.
          expect(el.querySelector('.para__tag')?.textContent, `${view}, line ${line} has the tag`).toBe(MESSAGES.spacingChanged);
        }
        // The signs of the changed spacing, struck in red or highlighted in green, and their words. In Side
        // by Side, spacing that was only added has its signs on the new side only.
        const signs = els.flatMap((el) => Array.from(el.querySelectorAll('.ws')));
        expect(signs.length, `${view}, line ${line} has spacing signs`).toBeGreaterThan(0);
        for (const sign of signs) {
          expect(sign.querySelector('[aria-hidden="true"]')!.textContent).toMatch(/^[·→↵]+$/);
          expect(sign.querySelector('.visually-hidden')!.textContent).toMatch(/^\d+ (space|tab|line break)s?( and \d+ (space|tab|line break)s?)* (added|removed)$/);
          expect(['DEL', 'INS']).toContain(sign.tagName);
        }
      }
    }
    // Side by Side, line 5: a space became a tab: "·" struck on the old side, "→" highlighted on the new side.
    tab('side');
    const old5 = document.querySelector('#old-5 .ws')!, new5 = document.querySelector('#new-5 .ws')!;
    expect([old5.tagName, old5.querySelector('[aria-hidden]')!.textContent, old5.querySelector('.visually-hidden')!.textContent]).toEqual(['DEL', '·', '1 space removed']);
    expect([new5.tagName, new5.querySelector('[aria-hidden]')!.textContent, new5.querySelector('.visually-hidden')!.textContent]).toEqual(['INS', '→', '1 tab added']);
    // Line 3: three spaces added at the end, which were invisible before.
    expect(document.querySelector('#new-3 .ws [aria-hidden]')!.textContent).toBe('···');
    expect(document.querySelector('#new-3 .ws .visually-hidden')!.textContent).toBe('3 spaces added');
    // Line 9 is a real edit: no tag and no spacing sign.
    for (const el of Array.from(document.querySelectorAll('#old-9, #new-9'))) {
      expect(el.querySelector('.para__tag')).toBeNull();
      expect(el.querySelector('.ws')).toBeNull();
    }
  });
});
