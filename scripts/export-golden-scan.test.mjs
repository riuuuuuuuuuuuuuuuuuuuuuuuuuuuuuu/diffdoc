// The export model of the scanned pair against its golden JSON file (Stage 9 Part B, plan decision
// 11): pdf-09-scanned-text-edited, read by tesseract.js in Node as the answer key reads it
// (scripts/eval.mjs), with the list order the screen uses. The other golden files are checked by
// apps/web/src/export/model.test.ts; this one is here, in Node's own test runner (as the engine's
// scan tests are), because reading a scan takes longer than the web tests' 15 s limit for one test
// when the machine is loaded.
//
// A golden file is protected like an expected.json (decision 11 (a)): this test never rewrites it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareFiles } from '../packages/engine/src/compare.ts';
import { createNodeOcrEngine } from '../packages/engine/src/readers/pdf/ocr.node.ts';
import { ensureOcrModel } from './fetch-ocr-model.mjs';
import { exportModel } from '../apps/web/src/export/model.ts';
import { toJson } from '../apps/web/src/export/json.ts';
import { listOrder, listRows } from '../apps/web/src/listRows.ts';

const KEY = new URL('../answer-key/pairs/pdf-09-scanned-text-edited/', import.meta.url);
const GOLDEN = new URL('../apps/web/src/export/golden/pdf-09-scanned-text-edited.json', import.meta.url);

test('the export model of a scanned pair is its golden file (pdf-09, Stage 9 Part B)', async () => {
  await ensureOcrModel();
  const ocrEngine = createNodeOcrEngine();
  try {
    const file = (side) => ({ name: `${side}.pdf`, bytes: new Uint8Array(readFileSync(new URL(`${side}.pdf`, KEY))) });
    const result = await compareFiles(file('old'), file('new'), {}, { ocrEngine });
    assert.equal(result.kind, 'result');
    const model = exportModel({
      result,
      order: listOrder(listRows(result.changes)),
      filters: { types: [], contents: [] },
      query: '',
      switches: { available: ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation'], on: [], hidden: {} },
      // The fixed clock of every golden file (model.test.ts).
      exportedAt: new Date('2026-11-15T21:00:00Z'),
      comparedAt: new Date('2026-11-15T20:58:00Z'),
      zoneOffsetMinutes: 60,
    });
    assert.equal(toJson(model), readFileSync(GOLDEN, 'utf8'));
  } finally {
    await ocrEngine.close();
  }
});
