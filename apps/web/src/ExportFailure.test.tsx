// An export that fails says so (Stage 10 Part B, SPEC decision 186): nothing fails silently.
// The PDF report's maker cannot be loaded here, so the export ends in the message that says a
// part of DiffDoc could not be loaded: the network is the problem, and not the user's file.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LoadFailure, MESSAGES, compareFiles, type InputFile } from '@diffdoc/engine';
import { Result } from './Result.tsx';

vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));
// The save step: nothing may be saved when the export failed.
vi.mock('./export/save.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./export/save.ts')>();
  return { ...real, saveFile: () => { throw new Error('nothing may be saved when the export failed'); } };
});
// The report's maker cannot be loaded: the file of ours did not arrive.
vi.mock('./export/pdf.ts', () => ({
  PdfMaker: { create: async () => { throw new LoadFailure("The PDF report's maker could not be loaded: Failed to fetch"); } },
  drawPdfReport: vi.fn(),
}));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

afterEach(() => { cleanup(); });

const KEY = '../../answer-key/pairs';
const pair = (dir: string, ext: string): [InputFile, InputFile] => [
  { name: `old.${ext}`, bytes: new Uint8Array(readFileSync(`${KEY}/${dir}/old.${ext}`)) },
  { name: `new.${ext}`, bytes: new Uint8Array(readFileSync(`${KEY}/${dir}/new.${ext}`)) },
];

describe('an export that fails (Stage 10 Part B, decision 186)', () => {
  it('says that a part could not be loaded, and saves nothing', async () => {
    const outcome = await compareFiles(...pair('text-01-words-edited', 'txt'), {});
    if (outcome.kind !== 'result') throw new Error(`expected a result, got a refusal: ${outcome.message}`);
    render(<Result shown={outcome} onBack={() => {}} />);
    fireEvent.click(document.querySelector<HTMLButtonElement>('.export__button')!);
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-export="pdf"]')!);
    await waitFor(() => expect(screen.getByText(MESSAGES.partNotLoaded)).toBeTruthy());
    // The message is an alert, so a screen reader says it too.
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(MESSAGES.partNotLoaded);
  });
});
