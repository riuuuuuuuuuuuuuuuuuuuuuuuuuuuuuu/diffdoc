// npm run eval: runs the answer key (SPEC.md section 10) and reports
// missed changes and false alarms (SPEC.md section 11).
//
// First it checks the answer key itself: every pair in answer-key/index.json
// is present and each expected.json only uses
// labels, change types and content types from SPEC.md sections 3 and 4, and
// gives every change a location (section 5). It also checks area position
// words (3.8), summary counts (4) and that every refusal has an exact message (8).
// Then it runs the engine on every pair it can handle and scores it. It fails
// on any miss or false alarm, and if any pair listed in answer-key/scored.json
// is no longer scored, so results can never quietly get worse.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureOversizedPdf } from './build-oversized-pdf.mjs';
import { changedWords, checkFiles, formatLocation, summarize } from '../packages/engine/src/index.ts';
// Reads formats still being built too (Stage 4 decision 51); the site uses compareFiles.
import { compareWithUnfinishedReaders } from '../packages/engine/src/compare.ts';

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

// ---------------------------------------------------------------------------
// Scoring (SPEC section 11): run the engine on every pair it can handle and
// count missed changes and false alarms per pair.

/** Fields the eval knows how to check. Any other field in expected.json stops the eval. */
const CHECKED = ['type', 'contentType', 'oldLocation', 'newLocation', 'oldValue', 'newValue', 'wordsRemoved', 'wordsAdded', 'markers', 'property', 'text', 'oldStyle', 'newStyle', 'cells', 'runsThroughout'];
const IDENTITY = ['label', 'location'];

const scored = JSON.parse(readFileSync(join(keyDir, 'scored.json'), 'utf8'));
const mustScore = new Set(scored.pairs);
const results = [];
let failed = false;

/**
 * The ROADMAP stage that will make each pair not scored yet pass. Pairs are
 * matched by id prefix; the longest match wins. Every unscored pair must have one.
 */
const FOR_LATER = {
  // Word, a step at a time (docs/STAGE4_PLAN.md section 4).
  'docx-05-': 'Stage 6', // images inside Word files
  'pdf-01-': 'Stage 4', 'pdf-02-': 'Stage 4', 'pdf-03-': 'Stage 4', 'pdf-08-': 'Stage 4', // PDF text, reading order, headers
  'pdf-04-': 'Stage 6', 'pdf-05-': 'Stage 6', 'pdf-06-': 'Stage 6', 'pdf-07-': 'Stage 6', // PDF pages and layout
  'pdf-09-': 'Stage 7', 'pdf-10-': 'Stage 7', 'pdf-11-': 'Stage 7', // scanned pages (OCR)
  'img-': 'Stage 5',
  'svg-': 'Stage 6',
  // Basic safety arrives with each reader (ROADMAP Stage 4): a damaged PDF.
  'unsafe-01-': 'Stage 4',
  'unsafe-04-': 'Stage 6', // SVG cleaned before anything else
};
/** Formats with a reader so far, finished or not. A pair with a FOR_LATER stage still waits. */
const READ = ['txt', 'md', 'docx'];

const stageFor = (id) => Object.entries(FOR_LATER)
  .filter(([prefix]) => id.startsWith(prefix))
  .sort(([a], [b]) => b.length - a.length)[0]?.[1];

for (const pair of index.pairs) {
  const exp = JSON.parse(readFileSync(join(keyDir, pair.expected), 'utf8'));
  const oldFile = { name: exp.files.old.name, bytes: new Uint8Array(readFileSync(join(keyDir, pair.old))) };
  const newFile = { name: exp.files.new.name, bytes: new Uint8Array(readFileSync(join(keyDir, pair.new))) };

  // Refusals decided by the front desk are scored now; others wait for their reader.
  let outcome;
  const intake = checkFiles(oldFile, newFile);
  if (intake.kind === 'refused') outcome = intake;
  else if (READ.includes(intake.old) && intake.old === intake.new && !stageFor(pair.id)) {
    outcome = await compareWithUnfinishedReaders(oldFile, newFile, exp.options);
  }
  else {
    const stage = stageFor(pair.id);
    if (!stage) { failed = true; console.log(`  FAIL  ${pair.id} is not scored and has no stage in FOR_LATER`); }
    results.push({ id: pair.id, status: 'later', reason: stage ?? 'no stage' });
    continue;
  }
  results.push({ id: pair.id, kind: exp.kind, ...score(exp, outcome) });
}

/** Compare one outcome with its expected.json. */
function score(exp, outcome) {
  const notes = [];
  if (exp.outcome === 'refuse') {
    if (outcome.kind !== 'refused') return { missed: 1, falseAlarms: outcome.changes.length, notes: ['expected a refusal, got a result'] };
    if (outcome.message !== exp.message) notes.push(`message: got "${outcome.message}", want "${exp.message}"`);
    if (exp.file && outcome.file !== exp.file) notes.push(`file: got ${outcome.file}, want ${exp.file}`);
    return { missed: notes.length ? 1 : 0, falseAlarms: 0, notes };
  }
  if (outcome.kind !== 'result') return { missed: exp.changes.length || 1, falseAlarms: 0, notes: [`refused: ${outcome.message}`] };

  const actual = outcome.changes.map(describe);
  const unmatched = new Set(actual.keys());
  let missed = 0;
  const order = [];
  for (const want of exp.changes) {
    const candidates = [...unmatched].filter((k) => actual[k].label === want.label && actual[k].location === want.location);
    if (!candidates.length) { missed++; notes.push(`MISSED ${want.label} @ ${want.location}`); continue; }
    // Several cards can share a label and a location ("Whole file"): prefer the one that matches in full.
    const k = candidates.find((c) => differences(want, actual[c]).length === 0) ?? candidates[0];
    unmatched.delete(k);
    order.push(k);
    const wrong = differences(want, actual[k]);
    if (wrong.length) {
      // A card in the right place with the wrong content is both missed and a false alarm.
      missed++;
      unmatched.add(k);
      notes.push(`WRONG ${want.label} @ ${want.location}: ${wrong.join('; ')}`);
    }
  }
  for (const k of unmatched) notes.push(`FALSE ALARM ${actual[k].label} @ ${actual[k].location}`);
  if (exp.ordered && order.some((k, i) => i > 0 && k < order[i - 1])) notes.push('ORDER: changes not in the expected order');
  const s = summarize(outcome.changes);
  if (JSON.stringify(s) !== JSON.stringify(exp.summary)) notes.push(`SUMMARY: got ${JSON.stringify(s)}`);
  return { missed: missed + (notes.some((n) => n.startsWith('ORDER')) ? 1 : 0), falseAlarms: unmatched.size, notes };
}

/** A change card in expected.json terms. */
function describe(card) {
  const out = { type: card.type, label: card.label, contentType: card.contentType, location: formatLocation(card.location) };
  if (card.oldLocation) { out.oldLocation = formatLocation(card.oldLocation); out.newLocation = out.location; }
  if (card.oldValue !== undefined) out.oldValue = card.oldValue;
  if (card.newValue !== undefined) out.newValue = card.newValue;
  if (card.markers) out.markers = card.markers;
  if (card.detail?.words) {
    out.wordsRemoved = changedWords(card.detail.words, 'removed');
    out.wordsAdded = changedWords(card.detail.words, 'added');
  }
  if (card.detail?.property) out.property = card.detail.property;
  if (card.label === 'Formatting changed') out.text = card.detail.text;
  if (card.detail?.oldStyle) { out.oldStyle = card.detail.oldStyle; out.newStyle = card.detail.newStyle; }
  if (card.label === 'Table row changed') out.cells = card.detail.cells;
  if (card.detail && 'runsThroughout' in card.detail) out.runsThroughout = card.detail.runsThroughout;
  return out;
}

function differences(want, got) {
  const wrong = [];
  for (const [field, value] of Object.entries(want)) {
    if (IDENTITY.includes(field)) continue;
    if (!CHECKED.includes(field)) { wrong.push(`eval cannot check "${field}" yet`); continue; }
    if (JSON.stringify(got[field]) !== JSON.stringify(value)) {
      wrong.push(`${field}: got ${JSON.stringify(got[field])}, want ${JSON.stringify(value)}`);
    }
  }
  return wrong;
}

// Report.
console.log('\nScored pairs:');
let totalMissed = 0;
let totalFalse = 0;
for (const r of results.filter((x) => x.status !== 'later')) {
  const ok = r.missed === 0 && r.falseAlarms === 0 && r.notes.length === 0;
  totalMissed += r.missed;
  totalFalse += r.falseAlarms;
  if (!ok) failed = true;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${r.id.padEnd(34)} missed ${r.missed}  false alarms ${r.falseAlarms}${r.kind === 'leave-alone' ? '  (leave-alone)' : ''}`);
  for (const n of r.notes) console.log(`          ${n}`);
}
const later = results.filter((x) => x.status === 'later');
console.log(`\nNot scored yet: ${later.length} pairs`);
for (const stage of [...new Set(later.map((x) => x.reason))].sort((a, b) => parseInt(a.slice(6)) - parseInt(b.slice(6)))) {
  const ids = later.filter((x) => x.reason === stage).map((x) => x.id);
  console.log(`  ${stage} (${ids.length}): ${ids.join(', ')}`);
}

// The scored set may only grow (answer-key/scored.json).
const scoredNow = new Set(results.filter((x) => x.status !== 'later').map((x) => x.id));
for (const id of mustScore) {
  if (!scoredNow.has(id)) { failed = true; console.log(`  FAIL  ${id} is listed in scored.json but was not scored`); }
}
for (const id of scoredNow) {
  if (!mustScore.has(id)) { failed = true; console.log(`  FAIL  ${id} is now scored: add it to answer-key/scored.json`); }
}

console.log(`\nMissed changes: ${totalMissed}   False alarms: ${totalFalse}   (${scoredNow.size} pairs scored)`);
if (failed) {
  console.log('\nEVAL FAILED');
  process.exit(1);
}
