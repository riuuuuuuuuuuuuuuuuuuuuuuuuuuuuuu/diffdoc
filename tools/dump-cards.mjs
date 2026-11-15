// A before/after proof tool (Stage 8 Part F): runs the engine on every pair of answer-key/scored.json
// with its own options, and writes one JSON file: for each pair, its cards (every field: label,
// location, old and new value, words, significance, markers, group; the crops of an area card as
// their sizes and a hash of their pixels) and, for a document pair, the views' jump targets and
// the number of rows. Run it before and after an engine change and diff the two files.
//
// Usage: node tools/dump-cards.mjs <out.json>
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareFiles } from '../packages/engine/src/compare.ts';
import { buildDocumentView } from '../packages/engine/src/view/document.ts';
import { buildWordView } from '../packages/engine/src/view/word.ts';
import { createNodeOcrEngine } from '../packages/engine/src/readers/pdf/ocr.node.ts';
import { useDecoder } from '../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../packages/engine/src/readers/raster/sharp-decoder.node.ts';

useDecoder(sharpDecoder);
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keyDir = join(root, 'answer-key');
const out = process.argv[2];
if (!out) { console.error('Usage: node tools/dump-cards.mjs <out.json>'); process.exit(2); }
const index = JSON.parse(readFileSync(join(keyDir, 'index.json'), 'utf8'));
const scored = new Set(JSON.parse(readFileSync(join(keyDir, 'scored.json'), 'utf8')).pairs);
const ocrEngine = createNodeOcrEngine();

/** Typed arrays (crops) as their length and a hash, so the dump stays small and exact. */
const plain = (value) => JSON.parse(JSON.stringify(value, (_, v) => (ArrayBuffer.isView(v)
  ? { bytes: v.byteLength, sha1: createHash('sha1').update(Buffer.from(v.buffer, v.byteOffset, v.byteLength)).digest('hex') } : v)));

const dump = {};
try {
  for (const pair of index.pairs) {
    if (!scored.has(pair.id)) continue;
    const exp = JSON.parse(readFileSync(join(keyDir, pair.expected), 'utf8'));
    const file = (side) => ({ name: exp.files[side].name, bytes: new Uint8Array(readFileSync(join(keyDir, pair[side]))) });
    let docs;
    const outcome = await compareFiles(file('old'), file('new'), exp.options, { ocrEngine, onDocuments: (a, b) => { docs = [a, b]; } });
    const entry = { kind: outcome.kind };
    if (outcome.kind === 'result') {
      entry.changes = plain(outcome.changes);
      entry.notices = outcome.notices;
      if (docs) {
        const view = docs[0].format === 'docx' || docs[0].format === 'pdf'
          ? buildWordView(docs[0], docs[1], outcome.changes, exp.options)
          : buildDocumentView(docs[0], docs[1], outcome.changes, exp.options);
        entry.view = { rows: view.rows.length, ...(view.targets ? { targets: view.targets } : {}), rowKinds: view.rows.map((r) => r.kind) };
      }
    } else entry.message = outcome.message;
    dump[pair.id] = entry;
  }
} finally {
  await ocrEngine.close?.();
}
writeFileSync(out, JSON.stringify(dump, null, 1));
console.log(`${Object.keys(dump).length} pairs written to ${out}`);
