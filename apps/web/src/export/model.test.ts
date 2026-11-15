// @vitest-environment node
//
// The export model against its golden JSON files (Stage 9 Part B, plan decision 11): the model of
// seven answer-key pairs here (one per format, text-07 also with Modified off and with a search, a
// swap group) and the scan in Node's test runner, made from the real engine's result on the answer key's own files, with the list
// order the screen uses (listRows, listOrder) and the filters and search the screen applies.
//
// A golden file is protected like an expected.json (decision 11 (a)): this test never rewrites one.
// When a golden file does not exist yet and DIFFDOC_WRITE_GOLDEN=1 is set, it is written once from
// the model and must then be checked by hand against the screen (the report says how); otherwise a
// missing file fails the test.
//
// The test runs in Node, not in jsdom: the PDF pages are drawn as the answer key draws them, and
// the JPEG is decoded by sharp, as in the answer key. The scanned pair's golden file
// (pdf-09-scanned-text-edited) is checked by scripts/export-golden-scan.test.mjs in Node's own test
// runner, as the engine's scan tests are: reading a scan with tesseract.js takes longer than this
// runner's 15 s limit for one test when the machine is loaded.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  SENSITIVITY, compareFiles, type ChangeCard, type ComparisonResult, type ContentType, type InputFile, type Switch,
} from '@diffdoc/engine';
import { useDecoder } from '../../../../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../../../../packages/engine/src/readers/raster/sharp-decoder.node.ts';
import { listOrder, listRows } from '../listRows.ts';
import { cardMatches } from '../search.ts';
import { exportModel, type ExportInput } from './model.ts';
import { toJson } from './json.ts';

const KEY = new URL('../../../../answer-key/pairs/', import.meta.url);
const GOLDEN = new URL('./golden/', import.meta.url);

// JPEG and WebP are decoded by the browser on the site; in Node, sharp stands in, as in the answer key (decision 89).
useDecoder(sharpDecoder);

/** The fixed clock of every golden file: exported at 21:00 UTC, compared two minutes before, UTC+01:00. */
const CLOCK = { exportedAt: new Date('2026-11-15T21:00:00Z'), comparedAt: new Date('2026-11-15T20:58:00Z'), zoneOffsetMinutes: 60 };

type ChangeType = ChangeCard['type'];

interface Case {
  readonly name: string;
  readonly dir: string;
  readonly ext: readonly [string, string];
  readonly switches: readonly Switch[];
  readonly types?: readonly ChangeType[];
  readonly contents?: readonly ContentType[];
  readonly query?: string;
  readonly slider?: boolean;
}

/** The switches each format shows (Result.tsx, IGNORE_SWITCHES). */
const TEXT: readonly Switch[] = ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation'];
const RICH: readonly Switch[] = [...TEXT, 'ignoreFormatting'];

const CASES: readonly Case[] = [
  { name: 'text-07-hundred-changes', dir: 'text-07-hundred-changes', ext: ['txt', 'txt'], switches: TEXT },
  { name: 'text-07-modified-off', dir: 'text-07-hundred-changes', ext: ['txt', 'txt'], switches: TEXT, types: ['Modified'] },
  { name: 'text-07-search', dir: 'text-07-hundred-changes', ext: ['txt', 'txt'], switches: TEXT, query: 'tower' },
  { name: 'md-03-bold-added', dir: 'md-03-bold-added', ext: ['md', 'md'], switches: RICH },
  { name: 'docx-20-repeated-swap', dir: 'docx-20-repeated-swap', ext: ['docx', 'docx'], switches: RICH },
  { name: 'pdf-06-image-swapped', dir: 'pdf-06-image-swapped', ext: ['pdf', 'pdf'], switches: TEXT },
  { name: 'img-02-several-areas-edited', dir: 'img-02-several-areas-edited', ext: ['png', 'png'], switches: [], slider: true },
  { name: 'img-12-camera-data-edited', dir: 'img-12-camera-data-edited', ext: ['jpg', 'jpg'], switches: [], slider: true },
  { name: 'svg-08-moved-and-changed', dir: 'svg-08-moved-and-changed', ext: ['svg', 'svg'], switches: ['ignoreCapitals', 'ignorePunctuation'] },
];

const results = new Map<string, Promise<ComparisonResult>>();
function resultOf(dir: string, ext: readonly [string, string]): Promise<ComparisonResult> {
  if (!results.has(dir)) {
    const file = (side: string, e: string): InputFile => ({ name: `${side}.${e}`, bytes: new Uint8Array(readFileSync(new URL(`${dir}/${side}.${e}`, KEY))) });
    results.set(dir, compareFiles(file('old', ext[0]), file('new', ext[1]), {}).then((outcome) => {
      if (outcome.kind !== 'result') throw new Error(`${dir}: refused: ${outcome.message}`);
      return outcome;
    }));
  }
  return results.get(dir)!;
}

/** The export input the screen hands over for this case: the list order as the screen makes it. */
function inputOf(result: ComparisonResult, c: Case): ExportInput {
  const types = c.types ?? [], contents = c.contents ?? [], query = c.query ?? '';
  const visible = result.changes.flatMap((card, k) => (!types.includes(card.type) && !contents.includes(card.contentType)
    && (!query || cardMatches(card, query, undefined)) ? [k] : []));
  return {
    result,
    order: listOrder(listRows(result.changes, visible)),
    filters: { types, contents },
    query,
    switches: { available: c.switches, on: [], hidden: {} },
    ...(c.slider ? { slider: { cutoff: SENSITIVITY, defaultCutoff: SENSITIVITY, hidden: 0 } } : {}),
    ...CLOCK,
  };
}

describe('the export model against its golden JSON files (Stage 9 Part B, decision 11)', () => {
  it.each(CASES.map((c) => [c.name, c] as const))('%s', async (name, c) => {
    const json = toJson(exportModel(inputOf(await resultOf(c.dir, c.ext), c)));
    const path = new URL(`${name}.json`, GOLDEN);
    if (!existsSync(path)) {
      if (process.env.DIFFDOC_WRITE_GOLDEN !== '1') throw new Error(`No golden file for ${name}. A golden file is written once, then checked by hand.`);
      writeFileSync(path, json);
    }
    expect(json).toBe(readFileSync(path, 'utf8'));
  });
});
