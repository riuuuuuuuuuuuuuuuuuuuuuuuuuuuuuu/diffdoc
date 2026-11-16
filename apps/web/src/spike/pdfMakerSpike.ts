// The PDF maker's spike page (Stage 9 Part E1): the maker, the font and the sample report, run in
// the browser on the built site. Part E2 removes this page and puts the PDF report in the Export
// Report menu, with the report itself (the summary page, every change, the thumbnails).
//
// The page compares the two files it is given with the site's own comparison worker, so the
// sample's changes are real changes, worded as the screen words them (cardText.ts), and the
// table row's cells are the view's cells (so the row reads "Q4 | 1,400").
import type { ChangeCard, DocumentView, Raster, WordPart, WordView } from '@diffdoc/engine';
import { SYMBOL, detailLine, tableRowWords, whereLine } from '../cardText.ts';
import { comparer } from '../comparer.ts';
import { PdfMaker } from '../export/pdf.ts';
import { toBase64 } from '../export/pdfFont.ts';
import { rasterPng } from '../export/pictures.ts';
import { SAMPLE_SCRIPTS, drawSampleReport, wordsForSide, type SampleChange, type SampleData, type SamplePicture, type SampleTableRow } from '../export/pdfSample.ts';

/** What the sample holds so far: the first card of each label it is given. */
const found = new Map<string, SampleChange>();
let tableRow: SampleTableRow | undefined;
let picture: SamplePicture | undefined;

const log = (line: string) => {
  const element = document.getElementById('log');
  if (element) element.textContent += `${line}\n`;
};

/** The changed words of a card, when it has them. */
function wordsOf(card: ChangeCard): readonly WordPart[] | undefined {
  const detail = card.detail as { words?: readonly WordPart[] } | undefined;
  return detail?.words;
}

/** The crops of an area card, as PNG data. */
async function cropsOf(card: ChangeCard): Promise<{ old?: string; new?: string }> {
  const detail = card.detail as { crops?: { old: Raster; new: Raster } } | undefined;
  if (!detail?.crops) return {};
  const [old, added] = await Promise.all([rasterPng(detail.crops.old, 384), rasterPng(detail.crops.new, 384)]);
  return { ...(old ? { old } : {}), ...(added ? { new: added } : {}) };
}

/** The table row of a Word view that the card at `index` names: its cells, as words. */
function rowOf(view: DocumentView | WordView | undefined, index: number): SampleTableRow | undefined {
  if (!view || !('kind' in view) || view.kind !== 'word') return undefined;
  for (const row of view.rows) {
    if (row.kind !== 'table') continue;
    for (const pair of row.rows) {
      const old = pair.kind === 'pair' || pair.kind === 'old' ? pair.old : undefined;
      const added = pair.kind === 'pair' || pair.kind === 'new' ? pair.new : undefined;
      if (!old || !added) continue;
      if (!old.changes.includes(index) && !added.changes.includes(index)) continue;
      return {
        old: wordsForSide(tableRowWords(old.cells), 'old'),
        new: wordsForSide(tableRowWords(added.cells), 'new'),
      };
    }
  }
  return undefined;
}

/** Keeps the first card of each label the sample shows. */
async function collect(changes: readonly ChangeCard[], view: DocumentView | WordView | undefined): Promise<void> {
  for (const [index, card] of changes.entries()) {
    if (card.label === 'Table row changed') {
      tableRow ??= rowOf(view, index);
      continue;
    }
    if (card.label === 'Area added' || card.label === 'Area removed' || card.label === 'Area changed') {
      if (picture) continue;
      const crops = await cropsOf(card);
      picture = { ...crops, where: whereLine(card) };
      continue;
    }
    if (found.has(card.label)) continue;
    const detail = detailLine(card);
    const words = wordsOf(card);
    found.set(card.label, {
      symbol: SYMBOL[card.type],
      label: card.label,
      where: whereLine(card),
      ...(detail ? { detail } : {}),
      ...(words ? { words } : {}),
      ...(card.oldValue !== undefined ? { oldValue: card.oldValue } : {}),
      ...(card.newValue !== undefined ? { newValue: card.newValue } : {}),
    });
  }
}

/** The sample's data, as it is so far. */
function sampleData(): SampleData {
  return {
    scripts: SAMPLE_SCRIPTS,
    changes: [...found.values()],
    ...(tableRow ? { tableRow } : {}),
    ...(picture ? { picture } : {}),
  };
}

/** Compares the two files the page was given, with the site's own worker. */
async function compare(): Promise<string> {
  const oldInput = document.getElementById('old') as HTMLInputElement;
  const newInput = document.getElementById('new') as HTMLInputElement;
  const oldFile = oldInput.files?.[0];
  const newFile = newInput.files?.[0];
  if (!oldFile || !newFile) throw new Error('Choose the two files first.');
  const outcome = await comparer.compare(
    { name: oldFile.name, bytes: new Uint8Array(await oldFile.arrayBuffer()) },
    { name: newFile.name, bytes: new Uint8Array(await newFile.arrayBuffer()) },
    {},
  );
  if (outcome.kind === 'cancelled') throw new Error('The comparison was cancelled.');
  if (outcome.kind === 'failed') throw new Error(outcome.error);
  if (outcome.kind !== 'result') throw new Error('message' in outcome ? outcome.message : 'The files were refused.');
  await collect(outcome.changes, outcome.view);
  log(`${oldFile.name} and ${newFile.name}: ${outcome.changes.length} changes, ${found.size} of them kept for the sample.`);
  return `${outcome.changes.length} changes`;
}

/** Makes the sample report and returns it as base64. */
async function make(standardFont: boolean): Promise<string> {
  const pdf = await PdfMaker.create({ standardFont });
  await drawSampleReport(pdf, sampleData());
  const bytes = pdf.bytes();
  log(`The report is ${bytes.length.toLocaleString('en')} bytes${standardFont ? ' (without the font)' : ''}.`);
  return toBase64(bytes);
}

const spike = {
  compare,
  make: () => make(false),
  makeStandard: () => make(true),
  /** What the sample holds so far, for the check to read. */
  sample: () => sampleData(),
};

declare global {
  interface Window {
    spike: typeof spike;
  }
}

window.spike = spike;

document.getElementById('compare')?.addEventListener('click', () => { compare().catch((error) => log(`Error: ${error.message}`)); });
document.getElementById('make')?.addEventListener('click', () => { make(false).catch((error) => log(`Error: ${error.message}`)); });
document.getElementById('makeStandard')?.addEventListener('click', () => { make(true).catch((error) => log(`Error: ${error.message}`)); });
