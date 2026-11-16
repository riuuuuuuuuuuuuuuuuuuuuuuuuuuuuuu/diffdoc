// Screen tests for the Export Report button and its menu, and the JSON export (Stage 9 Part B, plan
// decisions 1, 2, 4, 9 and 14): the button sits at the right of the result head with "Processed on
// your device" under it, on every result; the menu lists only the exports that are built (JSON, HTML from Part C,
// PNG from Part D and the PDF report from Part E2a); its
// foot has the privacy line, and the location line only when the export holds a "GPS position"
// Metadata changed card (not when a filter or the search hides it); the button is off, with the
// reason in words, while the files are compared again or a PDF's pages are still drawn; and the JSON
// the screen saves is the golden file, with a filter and with a search on.
//
// Every result is the real engine's, on the answer key's own files. The GPS pair is the one place a
// file is made for the test: no answer-key pair has a GPS position, so img-12's old picture is saved
// twice with a camera block written here, the second time with a GPS position (the picture data is
// the answer key's own bytes).
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { MESSAGES, compareFiles, type CompareOptions, type HiddenCounts, type InputFile, type RecompareRun } from '@diffdoc/engine';
import { hiddenCounts, type Recompare } from '../../../packages/engine/src/compare.ts';
import { useDecoder } from '../../../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../../../packages/engine/src/readers/raster/sharp-decoder.node.ts';
import { ExportMenu } from './ExportMenu.tsx';
import { Result, type Shown } from './Result.tsx';
import { exportFileName } from './export/save.ts';

vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));
// The save step: what would be downloaded is kept here instead.
const saved: { name: string; text: string }[] = [];
vi.mock('./export/save.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./export/save.ts')>();
  return { ...real, saveFile: (name: string, blob: Blob) => { void blob.text().then((text) => saved.push({ name, text })); } };
});

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};
// JPEG is decoded by the browser on the site; here, sharp stands in, as in the answer key (decision 89).
useDecoder(sharpDecoder);

afterEach(() => { cleanup(); saved.length = 0; });

const KEY = '../../answer-key/pairs';
const pair = (dir: string, ext: string): [InputFile, InputFile] => [
  { name: `old.${ext}`, bytes: new Uint8Array(readFileSync(`${KEY}/${dir}/old.${ext}`)) },
  { name: `new.${ext}`, bytes: new Uint8Array(readFileSync(`${KEY}/${dir}/new.${ext}`)) },
];

/** The first comparison, and the comparison again from the files it kept (SPEC decision 170). */
async function kept([oldFile, newFile]: [InputFile, InputFile]): Promise<{ shown: Shown; recompare: (options: CompareOptions) => Promise<RecompareRun> }> {
  let again: Recompare | undefined;
  const outcome = await compareFiles(oldFile, newFile, {}, { onRecompare: (r) => { again = r; } });
  if (outcome.kind !== 'result') throw new Error(`expected a result, got a refusal: ${outcome.message}`);
  return {
    shown: outcome,
    recompare: async (options) => {
      const result = await again!(options);
      if (result.kind !== 'result') return { kind: 'recompared', outcome: result, hidden: {} };
      const hidden: HiddenCounts = await hiddenCounts(again!, options, result.changes.length);
      return { kind: 'recompared', outcome: result, hidden };
    },
  };
}

let text07Once: ReturnType<typeof kept> | undefined;
const text07 = () => (text07Once ??= kept(pair('text-07-hundred-changes', 'txt')));

// --- the GPS pair: img-12's old picture with a camera block written here ---

type Value = { type: 2; text: string } | { type: 4; long: number } | { type: 5; rationals: [number, number][] };
/** A TIFF block, little-endian: IFD0 at 8 and a GPS IFD at 0x200 (the same layout as readers/raster/facts.test.ts). */
function tiff(ifd0: Record<number, Value>, gps: Record<number, Value>): Uint8Array {
  const out = new Uint8Array(0x400);
  const view = new DataView(out.buffer);
  out.set([0x49, 0x49]); view.setUint16(2, 42, true); view.setUint32(4, 8, true);
  const all = { ...ifd0, ...(Object.keys(gps).length ? { 0x8825: { type: 4, long: 0x200 } as Value } : {}) };
  const write = (at: number, entries: Record<number, Value>) => {
    const tags = Object.keys(entries).map(Number).sort((a, b) => a - b);
    view.setUint16(at, tags.length, true);
    let data = at + 2 + tags.length * 12 + 4;
    tags.forEach((tag, n) => {
      const e = at + 2 + n * 12, v = entries[tag]!;
      view.setUint16(e, tag, true); view.setUint16(e + 2, v.type, true);
      if (v.type === 2) { const t = new TextEncoder().encode(`${v.text}\0`); view.setUint32(e + 4, t.length, true); if (t.length <= 4) out.set(t, e + 8); else { view.setUint32(e + 8, data, true); out.set(t, data); data += t.length; } }
      else if (v.type === 4) { view.setUint32(e + 4, 1, true); view.setUint32(e + 8, v.long, true); }
      else { view.setUint32(e + 4, v.rationals.length, true); view.setUint32(e + 8, data, true); v.rationals.forEach(([a, b], i) => { view.setUint32(data + i * 8, a, true); view.setUint32(data + i * 8 + 4, b, true); }); data += v.rationals.length * 8; }
    });
  };
  write(8, all);
  if (Object.keys(gps).length) write(0x200, gps);
  return out;
}
/** img-12's old picture with its camera block (APP1, Exif) replaced by `block`. */
function withExif(block: Uint8Array): Uint8Array {
  const jpeg = new Uint8Array(readFileSync(`${KEY}/img-12-camera-data-edited/old.jpg`));
  const length = (jpeg[4]! << 8) | jpeg[5]!; // the first segment is the Exif APP1 (checked below)
  if (jpeg[3] !== 0xe1) throw new Error('img-12 old.jpg does not start with its Exif block');
  const body = Uint8Array.from([...new TextEncoder().encode('Exif\0\0'), ...block]);
  const segment = Uint8Array.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 255, ...body]);
  return Uint8Array.from([0xff, 0xd8, ...segment, ...jpeg.subarray(4 + length)]);
}
const text = (s: string): Value => ({ type: 2, text: s });
const dms = (d: number, m: number, s: number): Value => ({ type: 5, rationals: [[d, 1], [m, 1], [s, 1]] });
const gpsPair = (): [InputFile, InputFile] => [
  { name: 'old.jpg', bytes: withExif(tiff({ 0x0110: text('Cam 1') }, {})) },
  { name: 'new.jpg', bytes: withExif(tiff({ 0x0110: text('Cam 2') }, { 0x0001: text('N'), 0x0002: dms(51, 30, 0), 0x0003: text('W'), 0x0004: dms(0, 7, 30) })) },
];

const button = () => document.querySelector<HTMLButtonElement>('.export__button')!;
const menu = () => document.querySelector<HTMLElement>('#export-menu')!;
const choices = () => Array.from(document.querySelectorAll<HTMLElement>('.export__choice .export__name')).map((e) => e.textContent);
const privacy = () => Array.from(document.querySelectorAll<HTMLElement>('.export__privacy')).map((e) => e.textContent);
const toggle = (type: string) => document.querySelector<HTMLButtonElement>(`.filters__types .filter--${type.toLowerCase()}`)!;
const search = (value: string) => fireEvent.change(document.querySelector<HTMLInputElement>('.search input')!, { target: { value } });
/** The JSON the screen saved, without its date (the screen's own clock), as an object. */
async function savedJson() {
  fireEvent.click(button());
  fireEvent.click(document.querySelector<HTMLButtonElement>('[data-export="json"]')!);
  await waitFor(() => expect(saved).toHaveLength(1));
  return { name: saved[0]!.name, json: JSON.parse(saved[0]!.text) as Record<string, unknown> };
}
const golden = (name: string) => JSON.parse(readFileSync(`src/export/golden/${name}.json`, 'utf8')) as Record<string, unknown>;
const withoutDate = ({ date: _date, ...rest }: Record<string, unknown>) => rest;

describe('the Export Report button and its menu (Stage 9 Part B, plan decisions 2 and 9)', () => {
  it('sits at the right of the head with "Processed on your device" under it; the menu lists the exports that are built, with the privacy line', async () => {
    const { shown, recompare } = await text07();
    const { container } = render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    const side = container.querySelector('.results__head > .results__side')!;
    expect(side.previousElementSibling!.classList.contains('results__title')).toBe(true);
    expect(side.firstElementChild!.classList.contains('export')).toBe(true);
    expect(side.lastElementChild!.textContent).toBe(' Processed on your device');
    expect(button().textContent).toBe(' Export Report');
    expect(button().disabled).toBe(false);
    expect(button().getAttribute('aria-expanded')).toBe('false');
    expect(menu().hidden).toBe(true);
    fireEvent.click(button());
    expect(button().getAttribute('aria-expanded')).toBe('true');
    expect(menu().hidden).toBe(false);
    expect(choices()).toEqual(['JSON', 'HTML', 'PNG', 'PDF report']);
    expect(privacy()).toEqual([MESSAGES.exportPrivacy]);
    // Esc closes the menu and gives the focus back to the button.
    document.querySelector<HTMLButtonElement>('[data-export="json"]')!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(menu().hidden).toBe(true);
    expect(document.activeElement).toBe(button());
  });

  it('is on a result with no differences too', async () => {
    const { shown } = await kept(pair('docx-10-properties-ignored', 'docx'));
    expect(shown.changes).toHaveLength(0);
    // With no comparison again to offer, the screen is the "nothing" screen (RES-5).
    render(<Result shown={shown} onBack={() => {}} />);
    expect(document.querySelector('.nothing h2')!.textContent).toBe(MESSAGES.noDifferences);
    expect(button().disabled).toBe(false);
    const { json } = await savedJson();
    expect((json.summary as { total: number }).total).toBe(0);
    expect(json.notices).toEqual([MESSAGES.noDifferences]);
  });

  it('is off, with the reason in words, while the files are compared again', async () => {
    const { shown } = await text07();
    // A comparison again that has not answered yet.
    render(<Result shown={shown} onBack={() => {}} recompare={() => new Promise<RecompareRun>(() => {})} />);
    const spacing = Array.from(document.querySelectorAll<HTMLLabelElement>('.ignore__switch')).find((l) => l.textContent === 'Ignore spacing')!.querySelector('input')!;
    fireEvent.click(spacing);
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(document.querySelector('#export-off')!.textContent).toBe(MESSAGES.exportOffComparing);
    expect(button().getAttribute('aria-describedby')).toBe('export-off');
  });

  it('is off, with the reason in words, while a PDF\'s pages are still drawn', async () => {
    // pdf-06's real result, shown as the worker shows it before its pages are drawn (Stage 6 Part E).
    const { shown } = await kept(pair('pdf-06-image-swapped', 'pdf'));
    render(<Result shown={{ ...shown, pending: { done: 0, pairs: 1 } }} onBack={() => {}} />);
    expect(button().disabled).toBe(true);
    expect(document.querySelector('#export-off')!.textContent).toBe(MESSAGES.exportOffPages);
  });
});

describe('the Cancel of a slow export (Stage 9 Part E2a, plan decision 10)', () => {
  it('is there while the export is made, and stops it', () => {
    let cancelled = 0;
    render(<ExportMenu choices={[]} offReason={MESSAGES.exportMakingProgress(MESSAGES.exportPdf, 40, 100)} gps={false}
      onCancel={() => { cancelled++; }} />);
    expect(document.querySelector('#export-off')!.textContent).toBe(MESSAGES.exportMakingProgress(MESSAGES.exportPdf, 40, 100));
    const cancel = document.querySelector<HTMLButtonElement>('.export__cancel')!;
    expect(cancel.textContent).toBe(MESSAGES.exportCancel);
    fireEvent.click(cancel);
    expect(cancelled).toBe(1);
  });

  it('is not there when no export is being made', () => {
    render(<ExportMenu choices={[]} gps={false} />);
    expect(document.querySelector('#export-off')).toBeNull();
    expect(document.querySelector('.export__cancel')).toBeNull();
  });
});

describe('the location line (plan decision 9, decision 14 (b))', () => {
  it('shows when the export holds the "GPS position" card, and not when a filter or the search hides it', async () => {
    const { shown } = await kept(gpsPair());
    const fields = shown.changes.map((c) => (c.label === 'Metadata changed' ? c.detail.property : c.label));
    expect(fields).toEqual(expect.arrayContaining(['GPS position', 'Model']));
    render(<Result shown={shown} onBack={() => {}} />);
    fireEvent.click(button());
    expect(privacy()).toEqual([MESSAGES.exportPrivacy, MESSAGES.exportGps]);
    // The JSON holds the card.
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-export="json"]')!);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect((JSON.parse(saved[0]!.text).changes as { detail?: { property?: string } }[]).some((c) => c.detail?.property === 'GPS position')).toBe(true);

    // The search hides the GPS card: no line.
    search('Model');
    await waitFor(() => expect(document.querySelectorAll('.changes__list [data-change]')).toHaveLength(1));
    fireEvent.click(button());
    expect(menu().hidden).toBe(false);
    expect(privacy()).toEqual([MESSAGES.exportPrivacy]);
    fireEvent.click(button());
    search('');

    // The Content filter hides every Metadata card: no line.
    fireEvent.click(document.querySelector('.filters__content summary')!);
    const metadata = Array.from(document.querySelectorAll<HTMLLabelElement>('.filters__check')).find((l) => l.textContent?.startsWith('Metadata'))!.querySelector('input')!;
    fireEvent.click(metadata);
    fireEvent.click(button());
    expect(privacy()).toEqual([MESSAGES.exportPrivacy]);
  });
});

describe('the JSON the screen saves is the golden file (Stage 9 Part B, decision 11)', () => {
  it('text-07, nothing left out', async () => {
    const { shown, recompare } = await text07();
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    const { name, json } = await savedJson();
    expect(name).toMatch(/^diffdoc-new-\d{4}-\d{2}-\d{2}\.json$/);
    expect(withoutDate(json)).toEqual(withoutDate(golden('text-07-hundred-changes')));
  });

  it('text-07 with Modified off', async () => {
    const { shown, recompare } = await text07();
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    fireEvent.click(toggle('Modified'));
    const { json } = await savedJson();
    expect(withoutDate(json)).toEqual(withoutDate(golden('text-07-modified-off')));
  });

  it('text-07 with a search', async () => {
    const { shown, recompare } = await text07();
    render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
    search('tower');
    const { json } = await savedJson();
    expect(withoutDate(json)).toEqual(withoutDate(golden('text-07-search')));
  });

  it('docx-20 (a swap group) and svg-08 (an element moved and changed)', async () => {
    for (const [dir, ext] of [['docx-20-repeated-swap', 'docx'], ['svg-08-moved-and-changed', 'svg']] as const) {
      const { shown, recompare } = await kept(pair(dir, ext));
      render(<Result shown={shown} onBack={() => {}} recompare={recompare} />);
      const { json } = await savedJson();
      expect(withoutDate(json)).toEqual(withoutDate(golden(dir)));
      cleanup(); saved.length = 0;
    }
  });
});

describe('the file name (plan decision 9)', () => {
  const at = new Date('2026-11-15T23:30:00Z');
  it('is diffdoc-<new name without its extension>-<local date>.<extension>', () => {
    expect(exportFileName('Project_Proposal_v2.docx', 'json', at, 0)).toBe('diffdoc-Project_Proposal_v2-2026-11-15.json');
    // The date is the local date: 23:30 UTC is the next day at UTC+01:00.
    expect(exportFileName('report.pdf', 'pdf', at, 60)).toBe('diffdoc-report-2026-11-16.pdf');
  });
  it('cuts the name to 60 characters and makes unsafe characters "-"', () => {
    expect(exportFileName(`${'a'.repeat(70)}.txt`, 'json', at, 0)).toBe(`diffdoc-${'a'.repeat(60)}-2026-11-15.json`);
    expect(exportFileName('a<b>c:d"e/f\\g|h?i*j.md', 'html', at, 0)).toBe('diffdoc-a-b-c-d-e-f-g-h-i-j-2026-11-15.html');
    expect(exportFileName('no-extension', 'png', at, 0)).toBe('diffdoc-no-extension-2026-11-15.png');
  });
});
