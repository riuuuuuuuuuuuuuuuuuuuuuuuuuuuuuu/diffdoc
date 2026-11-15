// Screen tests for the row of a repeated swap (Stage 8 Part E2, plan decision 3, SPEC decisions 167
// and 174): one row for the cards that share a swap group, with its count of places, the swap in
// words and the first place; it opens and closes; Previous and Next walk every place and open it; a
// click on the closed row jumps to the first place; the markers of a card inside are on the row; and
// with the filters the row holds only the cards they leave.
//
// Every result is the real engine's, on the answer key's own files, except the one test of the
// markers: no answer-key pair has a swap group with a marked card, so that test takes text-08's
// real result and marks one of its cards (said in that test).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { MESSAGES, compareFiles, type ChangeCard, type InputFile } from '@diffdoc/engine';
import { Result, type Shown } from './Result.tsx';

// comparer.ts starts the comparison worker, which has no place in a DOM test.
vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

afterEach(cleanup);

async function real(dir: string, ext: string): Promise<Shown> {
  const file = (side: string): InputFile => ({ name: `${side}.${ext}`, bytes: new Uint8Array(readFileSync(`../../answer-key/pairs/${dir}/${side}.${ext}`)) });
  const outcome = await compareFiles(file('old'), file('new'));
  if (outcome.kind !== 'result') throw new Error(`expected a result, got a refusal: ${outcome.message}`);
  return outcome;
}

const heads = (container: HTMLElement) => Array.from(container.querySelectorAll<HTMLButtonElement>('.change-group__head'));
const current = (container: HTMLElement) => {
  const el = container.querySelector<HTMLElement>('.changes__list [aria-current="true"]');
  return el ? Number(el.dataset.change) : undefined;
};
const stepper = (container: HTMLElement) => container.querySelector('.stepper__where')?.textContent;
const nextKey = () => fireEvent.keyDown(window, { key: 'n' });

/** The row's label, swap line and place, as they read. */
function rowText(head: HTMLElement) {
  return {
    label: head.querySelector('.change__label')!.textContent,
    swap: head.querySelector('.change-group__swap')?.textContent,
    where: head.querySelector('.change__where')!.textContent,
  };
}

/** The common checks of a swap row: it shows, opens and closes, a click on the closed row jumps to its first place, and Next walks every place. */
async function checkSwapRow(shown: Shown, label: string, where: string) {
  const { container } = render(<Result shown={shown} onBack={() => {}} />);
  const group = shown.changes.flatMap((c, k) => (c.group?.startsWith('swap: ') ? [k] : []));
  expect(heads(container)).toHaveLength(1);
  const head = heads(container)[0]!;
  expect(rowText(head)).toEqual({ label, swap: '“Q4” → “Q1”', where });
  expect(head.getAttribute('aria-expanded')).toBe('false');
  const fields = container.querySelector(`#${head.getAttribute('aria-controls')}`) as HTMLElement;
  expect(fields.hidden).toBe(true);
  // Every place is inside, as its own card.
  expect(Array.from(fields.querySelectorAll<HTMLElement>('[data-change]')).map((b) => Number(b.dataset.change))).toEqual(group);
  // The summary still counts every card (SPEC section 4).
  expect(container.querySelector('.summary')!.textContent).toContain(`${shown.changes.length} change`);

  // A click on the closed row opens it and jumps to the first place.
  fireEvent.click(head);
  expect(head.getAttribute('aria-expanded')).toBe('true');
  expect(fields.hidden).toBe(false);
  expect(current(container)).toBe(group[0]);
  // A click on the open row closes it.
  fireEvent.click(head);
  expect(head.getAttribute('aria-expanded')).toBe('false');
  expect(fields.hidden).toBe(true);
  return { container, head, fields, group };
}

describe('the row of a repeated swap (Stage 8 Part E2, decision 174)', () => {
  it('text-08: one row, "Text changed · 12 places", the swap and the first place; it opens, closes, and Next walks all twelve', async () => {
    const shown = await real('text-08-repeated-swap', 'txt');
    const { container, head, fields, group } = await checkSwapRow(shown, 'Text changed · 12 places', 'Line 1');
    expect(group).toHaveLength(12);
    // The row is a real button with aria-expanded.
    expect(head.tagName).toBe('BUTTON');
    // Previous and Next walk every place and open the row. Start again from no current change.
    cleanup();
    const again = render(<Result shown={shown} onBack={() => {}} />).container;
    const seen: number[] = [];
    for (let k = 0; k < 12; k++) {
      nextKey();
      seen.push(current(again)!);
      expect(heads(again)[0]!.getAttribute('aria-expanded')).toBe('true');
      expect(stepper(again)).toBe(`Change ${k + 1} of 12`);
    }
    expect(seen).toEqual(group);
    void container; void fields;
  });

  it('docx-20: the body, a table cell and the header in one row, each label named, three places', async () => {
    const shown = await real('docx-20-repeated-swap', 'docx');
    const labels = shown.changes.map((c) => c.label);
    expect(labels).toEqual(['Header changed', 'Text changed', 'Table row changed']);
    const { container, group } = await checkSwapRow(shown, 'Header changed, Text changed, Table row changed · 3 places', 'Header (runs throughout)');
    void container;
    cleanup();
    const again = render(<Result shown={shown} onBack={() => {}} />).container;
    const seen: number[] = [];
    for (let k = 0; k < 3; k++) { nextKey(); seen.push(current(again)!); }
    expect(seen).toEqual(group);
    expect(heads(again)[0]!.getAttribute('aria-expanded')).toBe('true');
    // P walks back through the places too.
    fireEvent.keyDown(window, { key: 'p' });
    expect(current(again)).toBe(group[1]);
  });

  it('pdf-33: the same swap across three pages, "Text changed · 3 places", walked page by page', async () => {
    const shown = await real('pdf-33-repeated-swap', 'pdf');
    const { group } = await checkSwapRow(shown, 'Text changed · 3 places', 'Page 1');
    cleanup();
    const again = render(<Result shown={shown} onBack={() => {}} />).container;
    const seen: number[] = [];
    for (let k = 0; k < 3; k++) { nextKey(); seen.push(current(again)!); }
    expect(seen).toEqual(group);
  });

  it('text-11: only the exact swaps share a row; the look-alikes are cards of their own', async () => {
    const shown = await real('text-11-lookalike-swaps', 'txt');
    const { container } = render(<Result shown={shown} onBack={() => {}} />);
    expect(heads(container)).toHaveLength(1);
    expect(rowText(heads(container)[0]!)).toEqual({ label: 'Text changed · 4 places', swap: '“Q4” → “Q1”', where: 'Line 1' });
    // The two look-alikes ("q4" to "Q1" and "Q4" to "Q2") are plain cards, outside the row.
    const outside = Array.from(container.querySelectorAll<HTMLElement>('.changes__list > li > .change[data-change]')).map((b) => Number(b.dataset.change));
    expect(outside.map((k) => shown.changes[k]!.oldValue)).toEqual(['The q4 plan for repairs is ready.', 'The Q4 plan for shipping is ready.']);
    expect(outside.every((k) => shown.changes[k]!.group === undefined)).toBe(true);
  });

  it('a marked card inside the group: the closed row shows "Unsure" and "Read from a scan" too (built from text-08)', async () => {
    // No answer-key pair has a swap group with a marked card, so text-08's real result is taken and two
    // of its cards are marked, as a scanned page's cards are (SPEC 3.10).
    const real08 = await real('text-08-repeated-swap', 'txt');
    const changes: ChangeCard[] = real08.changes.map((c, k) => (k === 4 ? { ...c, markers: [MESSAGES.markerReadFromScan, MESSAGES.markerUnsure] }
      : k === 7 ? { ...c, markers: [MESSAGES.markerReadFromScan] } : c) as ChangeCard);
    const shown: Shown = { ...real08, changes };
    const { container } = render(<Result shown={shown} onBack={() => {}} />);
    const head = heads(container)[0]!;
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(Array.from(head.querySelectorAll('.marker')).map((m) => m.textContent)).toEqual([MESSAGES.markerReadFromScan, MESSAGES.markerUnsure]);
    expect(head.querySelector('.change__reason')!.textContent).toBe(MESSAGES.unsureReason);
    // The unmarked text-08 row has no marker.
    cleanup();
    const plain = render(<Result shown={real08} onBack={() => {}} />).container;
    expect(heads(plain)[0]!.querySelector('.marker')).toBeNull();
  });

  it('with the filters: the row holds only the cards they leave, and one card left is a plain card (docx-20)', async () => {
    const shown = await real('docx-20-repeated-swap', 'docx');
    const { container } = render(<Result shown={shown} onBack={() => {}} />);
    const menu = container.querySelector('.filters__menu') as HTMLElement;
    // Table off: the header and the body are left, two places.
    fireEvent.click(within(menu).getByRole('checkbox', { name: 'Table (1)' }));
    expect(heads(container)).toHaveLength(1);
    expect(rowText(heads(container)[0]!)).toEqual({ label: 'Header changed, Text changed · 2 places', swap: '“Q4” → “Q1”', where: 'Header (runs throughout)' });
    // Text off too, Table back on: only the table row is left, a plain card.
    fireEvent.click(within(menu).getByRole('checkbox', { name: 'Text (2)' }));
    fireEvent.click(within(menu).getByRole('checkbox', { name: 'Table (1)' }));
    expect(heads(container)).toHaveLength(0);
    const cards = Array.from(container.querySelectorAll<HTMLElement>('.changes__list [data-change]'));
    expect(cards.map((b) => b.querySelector('.change__label')!.textContent)).toEqual(['Table row changed']);
    // The summary never follows a filter.
    expect(container.querySelector('.summary')!.textContent).toBe('3 changes detected · 0 added · 0 removed · 3 modified');
  });
});
