// The screen's Cancel (Stage 9 Part F, plan decision 10): a slow export says how far it is, the
// Cancel stops it, and a stopped export saves nothing.
//
// The HTML export's slow part is stood in for here (the real one draws its pictures), so the export
// is still running when the Cancel is clicked.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { compareFiles, type InputFile } from '@diffdoc/engine';
import { useDecoder } from '../../../../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../../../../packages/engine/src/readers/raster/sharp-decoder.node.ts';
import { Result } from '../Result.tsx';

vi.mock('../comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));
// The save step: what would be downloaded is kept here instead.
const saved: { name: string; text: string }[] = [];
vi.mock('./save.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./save.ts')>();
  return { ...real, saveFile: (name: string, blob: Blob) => { void blob.text().then((text) => saved.push({ name, text })); } };
});
// The HTML export's slow part: it waits until the user stops it.
vi.mock('./htmlViews.ts', () => ({
  PAGE_PICTURE_CAP: 50,
  pagePairsOf: () => ({ rows: [], leftOut: 0 }),
  htmlViews: async ({ onPicture, cancelled }: { onPicture?: (done: number, all: number) => void; cancelled?: () => boolean }) => {
    onPicture?.(1, 2);
    while (!cancelled?.()) await new Promise((r) => setTimeout(r, 10));
    return { rows: [] };
  },
}));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};
useDecoder(sharpDecoder);

afterEach(() => { cleanup(); saved.length = 0; });

const KEY = '../../answer-key/pairs';
const pair = (dir: string, ext: string): [InputFile, InputFile] => [
  { name: `old.${ext}`, bytes: new Uint8Array(readFileSync(`${KEY}/${dir}/old.${ext}`)) },
  { name: `new.${ext}`, bytes: new Uint8Array(readFileSync(`${KEY}/${dir}/new.${ext}`)) },
];

describe('the Cancel of a slow export (Stage 9 Part F, plan decision 10)', () => {
  it('stops the export, says how far it was, and saves nothing', async () => {
    const outcome = await compareFiles(...pair('text-01-words-edited', 'txt'), {}, {});
    if (outcome.kind !== 'result') throw new Error(`expected a result, got a refusal: ${outcome.message}`);
    render(<Result shown={outcome} onBack={() => {}} />);
    fireEvent.click(document.querySelector<HTMLButtonElement>('.export__button')!);
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-export="html"]')!);
    // The line and the Cancel appear after about a second.
    await waitFor(() => expect(document.querySelector('#export-off')!.textContent).toBe('Making the HTML export: 1 of 2 pictures'), { timeout: 8000 });
    const cancel = document.querySelector<HTMLButtonElement>('.export__cancel')!;
    expect(cancel.textContent).toBe('Cancel');
    fireEvent.click(cancel);
    // Nothing was saved, and the button is on again.
    await waitFor(() => expect(document.querySelector<HTMLButtonElement>('.export__button')!.disabled).toBe(false));
    expect(saved).toHaveLength(0);
    expect(document.querySelector('.export__cancel')).toBeNull();
  });
});
