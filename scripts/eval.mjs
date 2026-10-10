// npm run eval: runs the answer key (SPEC.md section 10) and reports
// missed changes and false alarms (SPEC.md section 11).
//
// The engine does not exist yet. For now this checks that every pair in
// answer-key/index.json is present and that each expected.json only uses
// labels, change types and content types from SPEC.md sections 3 and 4, and
// gives every change a location (section 5). It also checks area position
// words (3.8), summary counts (4) and that every refusal has an exact message (8).

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureOversizedPdf } from './build-oversized-pdf.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keyDir = join(root, 'answer-key');

const CHANGE_TYPES = {
  Added: ['Paragraph added', 'Heading added', 'List item added', 'Table added',
    'Table row added', 'Image added', 'Page added', 'Header added', 'Footer added',
    'Area added', 'Element added'],
  Removed: ['Paragraph removed', 'Heading removed', 'List item removed', 'Table removed',
    'Table row removed', 'Image removed', 'Page removed', 'Header removed',
    'Footer removed', 'Area removed', 'Element removed'],
  Modified: ['Text changed', 'Paragraph moved', 'Heading changed', 'Heading moved',
    'List item changed', 'List item moved', 'Formatting changed', 'Style changed',
    'Table row changed', 'Table row moved', 'Image changed', 'Image moved',
    'Image resized', 'Page moved', 'Page layout changed',
    'Header changed', 'Footer changed', 'Document property changed',
    'Area changed', 'Image shifted', 'Image scaled', 'Image rotated',
    'Dimensions changed', 'Resolution changed', 'Format changed', 'Metadata changed',
    'Element changed', 'Element moved'],
};
const LABEL_TYPE = new Map(
  Object.entries(CHANGE_TYPES).flatMap(([type, labels]) => labels.map((l) => [l, type])),
);
const CONTENT_TYPES = new Set(['Text', 'Formatting', 'Image', 'Table', 'Page', 'Metadata', 'SVG element']);
const KINDS = new Set(['find-it', 'leave-alone', 'safety']);
// SPEC 3.8: area positions on a three-by-three grid.
const AREA_POSITIONS = new Set(['top left', 'top centre', 'top right', 'middle left', 'centre',
  'middle right', 'bottom left', 'bottom centre', 'bottom right']);

// The oversized PDF is not stored in the repo; build it if it is missing.
ensureOversizedPdf();

const index = JSON.parse(readFileSync(join(keyDir, 'index.json'), 'utf8'));
const problems = [];
const kinds = {};

for (const pair of index.pairs) {
  kinds[pair.kind] = (kinds[pair.kind] ?? 0) + 1;
  for (const f of [pair.old, pair.new, pair.expected]) {
    if (!existsSync(join(keyDir, f))) problems.push(`${pair.id}: missing ${f}`);
  }
  if (!existsSync(join(keyDir, pair.expected))) continue;
  const exp = JSON.parse(readFileSync(join(keyDir, pair.expected), 'utf8'));
  if (!KINDS.has(exp.kind)) problems.push(`${pair.id}: unknown kind "${exp.kind}"`);
  if (exp.kind === 'leave-alone' && exp.changes.length) {
    problems.push(`${pair.id}: leave-alone pair lists changes`);
  }
  // SPEC 3.9: SVG picture-side areas are a view, checked like changes but never counted.
  for (const c of [...exp.changes, ...(exp.pictureAreas ?? [])]) {
    const type = LABEL_TYPE.get(c.label);
    if (!type) problems.push(`${pair.id}: label "${c.label}" is not in SPEC section 3`);
    else if (type !== c.type) problems.push(`${pair.id}: "${c.label}" must be ${type}, not ${c.type}`);
    if (typeof c.location !== 'string' || !c.location) {
      problems.push(`${pair.id}: "${c.label}" has no location (SPEC section 5)`);
    }
    const area = /^Area (\d+) · (.+)$/.exec(c.location ?? '');
    if (area && !AREA_POSITIONS.has(area[2])) {
      problems.push(`${pair.id}: area position "${area[2]}" is not on the SPEC 3.8 grid`);
    }
    if (!CONTENT_TYPES.has(c.contentType)) {
      problems.push(`${pair.id}: content type "${c.contentType}" is not in SPEC section 4`);
    }
  }
  for (const c of exp.pictureAreas ?? []) {
    if (c.contentType !== 'Image' || !c.label.startsWith('Area ')) {
      problems.push(`${pair.id}: picture view may only hold Area entries with content type Image`);
    }
  }
  // SPEC section 4: the summary counts individual changes; grouping never changes it.
  // pictureAreas are left out on purpose (SPEC 3.9).
  if (exp.outcome === 'compare') {
    const count = (t) => exp.changes.filter((c) => c.type === t).length;
    const want = { total: exp.changes.length, added: count('Added'), removed: count('Removed'), modified: count('Modified') };
    if (JSON.stringify(exp.summary) !== JSON.stringify(want)) {
      problems.push(`${pair.id}: summary does not count every individual change`);
    }
  } else if (typeof exp.message !== 'string' || !exp.message) {
    problems.push(`${pair.id}: refused pair has no exact SPEC section 8 message`);
  }
}

console.log(`Answer key: ${index.pairs.length} pairs (${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(', ')})`);
if (problems.length) {
  console.log(`\n${problems.length} problem(s) in the answer key:`);
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log('Answer key files and labels: OK');
console.log('\nThe comparison engine is not built yet, so there is nothing to score.');
console.log('Missed changes: n/a   False alarms: n/a');
