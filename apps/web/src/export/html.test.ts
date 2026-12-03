// @vitest-environment node
//
// The HTML export of a code result (Stage 12 Part K, round 2, the owner's answer of 2026-12-03,
// 12.38): a code result's lines are drawn in the code (monospace) face, as the screen draws them,
// and every other result keeps the face it has.
//
// The face is the system's own: no font file is in the export, and the file's own policy is exactly
// the one it was.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildDocumentView, compareFiles, type DocumentModel, type InputFile } from '@diffdoc/engine';
import { listOrder, listRows } from '../listRows.ts';
import { exportModel, type ExportInput } from './model.ts';
import { HTML_POLICY, renderHtml } from './html.ts';

const KEY = new URL('../../../../answer-key/pairs/', import.meta.url);

/** The fixed clock: the export of every case is made at the same minute, so the files can be compared. */
const CLOCK = { exportedAt: new Date('2026-12-03T12:00:00Z'), comparedAt: new Date('2026-12-03T12:00:00Z'), zoneOffsetMinutes: 60 };

/** The HTML export of a pair of the answer key, with the document view the worker builds for it. */
async function htmlOf(dir: string, ext: readonly [string, string]): Promise<string> {
  const file = (side: string, e: string): InputFile => ({ name: `${side}.${e}`, bytes: new Uint8Array(readFileSync(new URL(`${dir}/${side}.${e}`, KEY))) });
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(file('old', ext[0]), file('new', ext[1]), {}, { onDocuments: (o, n) => { docs = [o, n]; } });
  if (outcome.kind !== 'result') throw new Error(`${dir}: refused: ${outcome.message}`);
  const view = docs ? buildDocumentView(docs[0], docs[1], outcome.changes, {}) : undefined;
  const input: ExportInput = {
    result: outcome,
    order: listOrder(listRows(outcome.changes)),
    filters: { types: [], contents: [] },
    query: '',
    switches: { available: [], on: [], hidden: {} },
    ...CLOCK,
  };
  return renderHtml(exportModel(input), input, { rows: view?.rows });
}

describe('the HTML export of a code result (12.38)', () => {
  it('a code result is drawn in the code face, as the screen draws it', async () => {
    const html = await htmlOf('code-01-js-word-changed', ['js', 'js']);
    // The view of the code carries the class, and the file carries the rule for it.
    expect(html).toContain('<div class="sbs sbs--code">');
    expect(html).toContain('.sbs--code .para__text,.sbs--code .para__line{font-family:ui-monospace');
    // The face is the system's own: no font file is in the file.
    expect(html).not.toContain('@font-face');
    expect(html).not.toContain('.ttf');
    // The file's own policy is exactly the one it was.
    expect(html).toContain(`<meta http-equiv="Content-Security-Policy" content="${HTML_POLICY}">`);
    // The code's words are in the file, with the line numbers.
    expect(html).toContain('export const greeting');
    expect(html).toContain('para__line');
  });

  it('a plain text result keeps the face it has', async () => {
    const html = await htmlOf('text-07-hundred-changes', ['txt', 'txt']);
    expect(html).toContain('<div class="sbs">');
    expect(html).not.toContain('sbs--code');
  });

  it('a Markdown result keeps the face it has', async () => {
    const html = await htmlOf('md-03-bold-added', ['md', 'md']);
    expect(html).toContain('<div class="sbs">');
    expect(html).not.toContain('sbs--code');
  });
});
