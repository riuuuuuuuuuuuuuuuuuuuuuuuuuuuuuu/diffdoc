// Screen tests for the keys (NAV-3, Stage 8 Part G, plan decision 10): `/` puts the cursor in the
// search box and Esc leaves it and clears it; the Keys hint names P, N and /; N, P and / never fire
// while the cursor is in any text box or input, or with Ctrl, Alt or Cmd held.
//
// The result is the real engine's, on the answer key's own files.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { buildDocumentView, compareFiles, type DocumentModel, type InputFile } from '@diffdoc/engine';
import { Result, type Shown } from './Result.tsx';

vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

afterEach(cleanup);

const dirOf = (dir: string) => `../../answer-key/pairs/${dir}`;
const file = (dir: string, side: string): InputFile => ({ name: `${side}.txt`, bytes: new Uint8Array(readFileSync(`${dirOf(dir)}/${side}.txt`)) });

let cached: Promise<Shown> | undefined;
/** text-08: twelve changes, all with "budget" in their line. */
const load = () => (cached ??= (async () => {
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(file('text-08-repeated-swap', 'old'), file('text-08-repeated-swap', 'new'), {}, { onDocuments: (a, b) => { docs = [a, b]; } });
  if (outcome.kind !== 'result') throw new Error('expected a result');
  return { ...outcome, view: buildDocumentView(docs![0], docs![1], outcome.changes, {}) };
})());

const box = () => document.querySelector<HTMLInputElement>('.search input')!;
const stepper = () => document.querySelector('.stepper__where')?.textContent;
const key = (target: Element | Window, k: string, extra: Record<string, boolean> = {}) => fireEvent.keyDown(target, { key: k, ...extra });

describe('the keys (NAV-3, Stage 8 Part G, plan decision 10)', () => {
  it('the Keys hint names P, N and /', async () => {
    render(<Result shown={await load()} onBack={() => {}} />);
    expect(document.querySelector('.stepper__keys')!.textContent).toBe('Keys: P previous, N next, / search');
    expect(box().getAttribute('aria-keyshortcuts')).toBe('/');
  });

  it('/ puts the cursor in the search box, and the / is not typed', async () => {
    render(<Result shown={await load()} onBack={() => {}} />);
    expect(document.activeElement).not.toBe(box());
    const event = key(document.body, '/');
    expect(event).toBe(false); // default prevented: the "/" is not typed into the box
    expect(document.activeElement).toBe(box());
    expect(box().value).toBe('');
  });

  it('Esc in the box clears it and leaves it, and N works again at once', async () => {
    render(<Result shown={await load()} onBack={() => {}} />);
    key(document.body, '/');
    fireEvent.change(box(), { target: { value: 'budget' } });
    key(box(), 'Escape');
    expect(box().value).toBe('');
    expect(document.activeElement).not.toBe(box());
    key(document.body, 'n');
    expect(stepper()).toBe('Change 1 of 12');
  });

  it('typing "n", "p" and "/" into the search box never jumps', async () => {
    render(<Result shown={await load()} onBack={() => {}} />);
    key(document.body, 'n');
    key(document.body, 'n');
    expect(stepper()).toBe('Change 2 of 12');
    box().focus();
    fireEvent.change(box(), { target: { value: 'budget' } });
    for (const k of ['n', 'p', '/', 'N', 'P', 'n', '/', 'p']) {
      expect(key(box(), k)).toBe(true); // the key is left to the box: nothing prevents it
      expect(stepper()).toBe('Change 2 of 12');
      expect(document.activeElement).toBe(box());
    }
    // As typed text they are the search and nothing else.
    fireEvent.change(box(), { target: { value: 'budget' } });
    expect(stepper()).toBe('Change 2 of 12');
  });

  it('N, P and / never fire in any other input (an Ignore switch, a Content entry)', async () => {
    const shown = await load();
    render(<Result shown={shown} onBack={() => {}} recompare={async () => ({ kind: 'recompared', outcome: shown, hidden: {} })} />);
    key(document.body, 'n');
    const inputs = [document.querySelector<HTMLInputElement>('.ignore__switch input')!, document.querySelector<HTMLInputElement>('.filters__check input')!];
    for (const input of inputs) {
      input.focus();
      for (const k of ['n', 'p', '/']) {
        key(input, k);
        expect(stepper()).toBe('Change 1 of 12');
        expect(document.activeElement).toBe(input);
      }
    }
  });

  it('N, P and / never fire with Ctrl, Alt or Cmd held', async () => {
    render(<Result shown={await load()} onBack={() => {}} />);
    key(document.body, 'n');
    for (const held of ['ctrlKey', 'altKey', 'metaKey']) {
      for (const k of ['n', 'p', '/']) {
        expect(key(document.body, k, { [held]: true })).toBe(true);
        expect(stepper()).toBe('Change 1 of 12');
        expect(document.activeElement).not.toBe(box());
      }
    }
  });
});
