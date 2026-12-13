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
//
// Pairs too slow for every commit are listed in answer-key/scored-slow.json
// instead: `npm run eval` leaves them out, and `npm run eval:slow` (this file
// with --slow) scores only them, printing how long each took. eval:slow must
// pass before a part is signed off.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureOversizedPdf } from './build-oversized-pdf.mjs';
import { ensureHostileFiles } from './build-hostile-files.mjs';
import { ensureOcrModel } from './fetch-ocr-model.mjs';
import { checkFiles } from '../packages/engine/src/index.ts';
import { score } from './eval-score.mjs';
// The misnamed pairs of Stage 13 Part H are checked against the engine's own matrix test: its
// fixture holds the 29 files and its source holds the answers it expects of them.
import { readFile } from '../packages/engine/src/intake/intake.ts';
import { extensionOf } from '../packages/engine/src/intake/detect.ts';
import { matrixFiles, matrixSource } from '../packages/engine/src/intake/misnamedFiles.fixture.ts';
// The same call the site makes: every format the front desk accepts has a reader now.
import { compareFiles } from '../packages/engine/src/compare.ts';
// The Markdown reading limit (SPEC Stage 10 decision 188): in Node the reading of a Markdown
// file runs in a worker thread, so the thread can be ended after LIMITS.mdReadSeconds.
import { compareWithMarkdownLimit } from '../packages/engine/src/compare/markdownLimit.node.ts';
import { compareSvgDrawings } from '../packages/engine/src/compare/svgPictures.ts';
import { drawSvgNode } from '../packages/engine/src/readers/svg/draw.node.ts';
import { createNodeOcrEngine } from '../packages/engine/src/readers/pdf/ocr.node.ts';
// pdf.js's own standard fonts and its no-WebAssembly fallbacks, the same ones the site serves
// (Stage 12 Part B1, the owner's approval of 2026-11-25). Without them pdf.js finds no standard
// fonts and draws a PDF page with its fallback font, so a page that is drawn differently is not
// seen as different (the pair pdf-07-layout-shifted was missed on GitHub because of it).
import { nodeEnvironment } from '../packages/engine/src/readers/pdf/pdfjs-assets.node.ts';
import { useDecoder } from '../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../packages/engine/src/readers/raster/sharp-decoder.node.ts';

// JPEG and WebP are decoded by the browser on the site; here, sharp stands in (Stage 5 decision 89).
useDecoder(sharpDecoder);

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const keyDir = join(root, 'answer-key');

const CHANGE_TYPES = {
  Added: ['Paragraph added', 'Heading added', 'List item added', 'Table added',
    'Table row added', 'Image added', 'Page added', 'Header added', 'Footer added',
    'Area added', 'Element added',
    // The code family (Stage 12 Part D): "Line added", the owner's answer of
    // 2026-11-24, question 12.3.
    'Line added'],
  Removed: ['Paragraph removed', 'Heading removed', 'List item removed', 'Table removed',
    'Table row removed', 'Image removed', 'Page removed', 'Header removed',
    'Footer removed', 'Area removed', 'Element removed',
    // The code family (Stage 12 Part D): "Line removed", question 12.3.
    'Line removed'],
  Modified: ['Text changed', 'Paragraph moved', 'Heading changed', 'Heading moved',
    'List item changed', 'List item moved', 'Formatting changed', 'Style changed',
    'Table row changed', 'Table row moved', 'Image changed', 'Image moved',
    'Image resized', 'Page moved', 'Page layout changed',
    'Header changed', 'Footer changed', 'Document property changed',
    'Area changed', 'Image shifted', 'Image scaled', 'Image rotated',
    'Dimensions changed', 'Resolution changed', 'Format changed', 'Metadata changed',
    'Element changed', 'Element moved',
    // The code family (Stage 12 Part D): "Line changed" and "Line moved", the owner's
    // answers of 2026-11-24, question 12.3, and of 2026-11-26, question 12.11.
    'Line changed', 'Line moved'],
};
const LABEL_TYPE = new Map(
  Object.entries(CHANGE_TYPES).flatMap(([type, labels]) => labels.map((l) => [l, type])),
);
const CONTENT_TYPES = new Set(['Text', 'Formatting', 'Image', 'Table', 'Page', 'Metadata', 'SVG element']);
const KINDS = new Set(['find-it', 'leave-alone', 'safety']);
const OPTIONS = new Set(['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation', 'ignoreFormatting', 'sensitivity']);
// SPEC 3.8: area positions on a three-by-three grid.
const AREA_POSITIONS = new Set(['top left', 'top centre', 'top right', 'middle left', 'centre',
  'middle right', 'bottom left', 'bottom centre', 'bottom right']);

// The oversized PDF is not stored in the repo; build it if it is missing.
ensureOversizedPdf();

// The hostile files of Stage 10 Part C that are too big to keep in the repo:
// built on demand, the way unsafe-05's PDF is.
ensureHostileFiles();

// The English model of the reading (Stage 7 Part C): 10.9 MB, not in the repository. It is
// fetched when it is missing, and the answer key runs offline once it is there.
await ensureOcrModel();

// The reading engine for scanned pages (Stage 7 Part C): tesseract.js in Node, one page at a
// time. It is closed at the end of the run.
const ocrEngine = createNodeOcrEngine();

// pdf.js's standard fonts, made once (Stage 12 Part B1). The site always serves them, so the
// answer key draws its PDF pages the way the site does.
const pageEnvironment = nodeEnvironment();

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
  // The switches a pair may turn on (NAV-7; `ignoreFormatting` is new in Stage 8, decision 5).
  for (const [name, value] of Object.entries(exp.options ?? {})) {
    if (!OPTIONS.has(name)) problems.push(`${pair.id}: unknown option "${name}"`);
    else if (name === 'sensitivity' ? typeof value !== 'number' : value !== true) problems.push(`${pair.id}: option "${name}" must be ${name === 'sensitivity' ? 'a number' : 'true'}`);
  }
  // `group` (Stage 8): a name shared by the cards that must be one group, so at least two of them.
  const groupNames = exp.changes.flatMap((c) => (c.group === undefined ? [] : [c.group]));
  for (const name of new Set(groupNames)) {
    if (typeof name !== 'string' || !name) problems.push(`${pair.id}: a group name must be a non-empty string`);
    else if (groupNames.filter((n) => n === name).length < 2) problems.push(`${pair.id}: group "${name}" has only one card`);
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

const SLOW = process.argv.includes('--slow');
const scored = JSON.parse(readFileSync(join(keyDir, 'scored.json'), 'utf8'));
const scoredSlow = JSON.parse(readFileSync(join(keyDir, 'scored-slow.json'), 'utf8'));
const slow = new Set(scoredSlow.pairs);
const mustScore = new Set(SLOW ? scoredSlow.pairs : scored.pairs);
const results = [];
let failed = false;
for (const id of scored.pairs) {
  if (slow.has(id)) { failed = true; console.log(`  FAIL  ${id} is in both scored.json and scored-slow.json`); }
}

/**
 * The ROADMAP stage that will make each pair not scored yet pass. Pairs are
 * matched by id prefix; the longest match wins. Every unscored pair must have one.
 */
const FOR_LATER = {
  // The scanned pairs (Stage 7 Part D): the speck rule (decision 15), the drop of a word the
  // reader is not sure of, after the layout (decision 16), the look-alike list (decision 19),
  // the letters rule (decision 17), the split rule (decision 18), the pages of two scans paired
  // by their read text (decision 20) and the turned page (decision 21) are built, and pdf-09,
  // pdf-10, pdf-11, pdf-27, pdf-29 and pdf-30 are scored.
  //
  // pdf-31 gives the four words the new side did not read, marked "Unsure": the one card the
  // owner accepts, so the pair stays unscored.
  'pdf-31-': 'Stage 7 (one card, accepted by the owner)',
  // The twelve pairs of docs/STAGE8_PLAN.md section 5, made in Stage 8 Part B. Part C builds what
  // they need (the repeated-replacement group, ignoreFormatting, punctuation between digits kept)
  // and moves them to answer-key/scored.json.
  //
  // Part C1 built the repeated-replacement group, so text-07, text-08, text-11, docx-20 and
  // pdf-33 are scored. Part C2 built the switches (ignoreFormatting, and the punctuation between
  // digits kept), so the other seven are scored too.
};
/** Formats with a reader so far, finished or not. A pair with a FOR_LATER stage still waits. */
// 'code' is the code family (Stage 12 Part D): the files of the Text & Code family that
// the line reader reads, and the files of a pair the pairing rule sends to it.
// 'odt', 'rtf' and 'doc' are the three document formats of Stage 13 (Parts C, D and E).
const READ = ['txt', 'md', 'code', 'docx', 'pdf', 'png', 'jpg', 'webp', 'svg', 'odt', 'rtf', 'doc'];

const stageFor = (id) => Object.entries(FOR_LATER)
  .filter(([prefix]) => id.startsWith(prefix))
  .sort(([a], [b]) => b.length - a.length)[0]?.[1];

for (const pair of index.pairs) {
  if (SLOW !== slow.has(pair.id)) {
    if (!SLOW) results.push({ id: pair.id, status: 'slow' });
    continue;
  }
  const exp = JSON.parse(readFileSync(join(keyDir, pair.expected), 'utf8'));
  const started = performance.now();
  const oldFile = { name: exp.files.old.name, bytes: new Uint8Array(readFileSync(join(keyDir, pair.old))) };
  const newFile = { name: exp.files.new.name, bytes: new Uint8Array(readFileSync(join(keyDir, pair.new))) };

  // Refusals decided by the front desk are scored now; others wait for their reader.
  let outcome;
  const intake = checkFiles(oldFile, newFile);
  if (intake.kind === 'refused') outcome = intake;
  else if (READ.includes(intake.old) && READ.includes(intake.new) && !stageFor(pair.id)) {
    // A Markdown pair is compared with the reading limit of decision 188: the reading runs in
    // a worker thread, so a file that takes too long is stopped and the message is shown.
    outcome = intake.old === 'md' && intake.new === 'md'
      ? await compareWithMarkdownLimit(oldFile, newFile, exp.options)
      : await compareFiles(oldFile, newFile, exp.options, { ocrEngine, pageEnvironment });
    // An SVG pair: the drawing the page would make (Stage 6 Part K, decision 137). The answer key runs in
    // Node, where there is no <img>, so sharp draws it (decision 153). The areas are a view onto the
    // source changes and are never counted (SPEC 3.9).
    if (outcome.kind === 'result' && outcome.pictureDraw) {
      const draw = outcome.pictureDraw;
      const [oldRaster, newRaster] = await Promise.all([
        drawSvgNode(draw.old, draw.size),
        drawSvgNode(draw.new, draw.size),
      ]);
      const compared = compareSvgDrawings(oldRaster, newRaster, { old: draw.oldMapping, new: draw.newMapping }, exp.options);
      outcome = { ...outcome, pictureView: { areas: compared.areas, note: compared.note } };
    }
  }
  else {
    const stage = stageFor(pair.id);
    if (!stage) { failed = true; console.log(`  FAIL  ${pair.id} is not scored and has no stage in FOR_LATER`); }
    results.push({ id: pair.id, status: 'later', reason: stage ?? 'no stage' });
    continue;
  }
  results.push({ id: pair.id, kind: exp.kind, seconds: (performance.now() - started) / 1000, ...score(exp, outcome) });
}

// ---------------------------------------------------------------------------
// The misnamed pairs of Stage 13 Part H must answer exactly as the engine's own matrix test says
// (packages/engine/src/intake/misnamedFiles.test.ts). The check reads the test's own expected
// lines (NAMES, EXPECTED_READS and EXPECTED_PAIRS) out of its source and compares them, line for
// line, with the front-desk answers of the generated pairs; the pair's bytes must be the
// fixture's bytes for that line, and its expected.json must say the same thing.

const MISNAMED_COMPARES = 'It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.';
const misnamedUnsupported = (extension) => `DiffDoc doesn't support .${extension} files. ${MISNAMED_COMPARES}`;
const MISNAMED_DAMAGED = "This file is damaged and couldn't be opened.";
const MISNAMED_KIND = `DiffDoc doesn't support this kind of file. ${MISNAMED_COMPARES}`;
const MISNAMED_PAIR = "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, two images, or two SVG files.";
const MISNAMED_UNSAFE = "This file couldn't be opened safely, so DiffDoc stopped.";
const misnamedRefusalIds = new Map([
  [misnamedUnsupported('rtf'), 'unsupported:rtf'],
  [misnamedUnsupported('doc'), 'unsupported:doc'],
  [misnamedUnsupported('odt'), 'unsupported:odt'],
  [misnamedUnsupported('zip'), 'unsupported:zip'],
  [misnamedUnsupported('xls'), 'unsupported:xls'],
  [MISNAMED_DAMAGED, 'damaged'],
  [MISNAMED_KIND, 'unsupported:kind'],
  [MISNAMED_PAIR, 'cannotPair'],
  [MISNAMED_UNSAFE, 'unsafe'],
]);

/** The id the matrix test gives an answer (its own `idOf`). */
function misnamedIdOf(result) {
  if (result.kind === 'read') return `read:${result.file.name}:${result.file.bytes.length}`;
  if (result.kind === 'accepted') return `accepted:${result.old}:${result.new}`;
  const message = misnamedRefusalIds.get(result.message) ?? `unexpected:${JSON.stringify(result.message)}`;
  return `refused:${result.file}:${message}`;
}

/** A read id without the file's name: the generated pair's files are old.* and new.*. */
const withoutName = (id) => (id.startsWith('read:') ? `read:${id.slice(id.lastIndexOf(':') + 1)}` : id);

/** The three expected lines of misnamedFiles.test.ts, read from its source (no eval, no import). */
function misnamedMatrixExpectations() {
  const source = readFileSync(join(root, 'packages/engine/src/intake/misnamedFiles.test.ts'), 'utf8');
  const block = (name) => {
    const start = source.indexOf(`const ${name} = [`);
    const end = source.indexOf('] as const;', start);
    if (start < 0 || end < 0) throw new Error(`misnamedFiles.test.ts: ${name} was not found`);
    return source.slice(start, end);
  };
  const names = [...block('NAMES').matchAll(/'([^']*)'/g)].map((m) => m[1]);
  const reads = [...block('EXPECTED_READS').matchAll(/'([^']*)'/g)].map((m) => m[1]);
  // EXPECTED_PAIRS holds one row a file; every row lists the answer of each of the 29 files, so
  // the rows are cut where a row's counts reach 29.
  const flat = [...block('EXPECTED_PAIRS').matchAll(/\['([^']*)', (\d+)\]/g)].map((m) => [m[1], Number(m[2])]);
  const pairs = [];
  for (let at = 0; at < flat.length;) {
    const row = [];
    let count = 0;
    while (at < flat.length && count < names.length) {
      row.push(...Array.from({ length: flat[at][1] }, () => flat[at][0]));
      count += flat[at][1];
      at += 1;
    }
    pairs.push(row);
  }
  return { names, reads, pairs };
}

/**
 * Every misnamed pair of the answer key, checked against the matrix test's own lines. Returns the
 * list of disagreements (empty when they agree line for line).
 */
async function checkMisnamedPairs() {
  const { names, reads, pairs } = misnamedMatrixExpectations();
  const problems = [];
  const found = index.pairs.filter((pair) => pair.id.startsWith('misnamed-'));
  if (names.length !== matrixFiles.length || reads.length !== names.length || pairs.length !== names.length) {
    problems.push(`the matrix test's lines were not read whole: ${names.length} names, ${reads.length} reads, ${pairs.length} pair rows, ${matrixFiles.length} files`);
    return problems;
  }
  for (const pair of found) {
    const exp = JSON.parse(readFileSync(join(keyDir, pair.expected), 'utf8'));
    const oldBytes = new Uint8Array(readFileSync(join(keyDir, pair.old)));
    const newBytes = new Uint8Array(readFileSync(join(keyDir, pair.new)));
    const oldName = exp.files.old.name;
    const newName = exp.files.new.name;
    // The line of the matrix this pair is: the file with the same bytes and the same ending.
    const at = matrixFiles.findIndex((file) => extensionOf(file.name) === extensionOf(oldName)
      && file.content.length === oldBytes.length
      && file.content.every((byte, k) => byte === oldBytes[k]));
    if (at < 0) {
      problems.push(`${pair.id}: no line of the matrix holds these bytes under this ending`);
      continue;
    }
    if (oldBytes.length !== newBytes.length || !oldBytes.every((byte, k) => byte === newBytes[k])) {
      problems.push(`${pair.id}: the two files do not hold the same bytes`);
    }
    const readAnswer = withoutName(misnamedIdOf(await readFile(matrixSource(matrixFiles[at]), 'old')));
    const pairAnswer = misnamedIdOf(checkFiles({ name: oldName, bytes: oldBytes }, { name: newName, bytes: newBytes }));
    if (readAnswer !== withoutName(reads[at])) {
      problems.push(`${pair.id}: the read answer is ${readAnswer}, the matrix test says ${reads[at]}`);
    }
    if (pairAnswer !== pairs[at][at]) {
      problems.push(`${pair.id}: the pair's answer is ${pairAnswer}, the matrix test says ${pairs[at][at]}`);
    }
    // The pair's own expected.json must say what the front desk says.
    if (pairAnswer.startsWith('accepted:')) {
      if (exp.outcome !== 'compare' || exp.changes.length !== 0 || exp.kind !== 'leave-alone') {
        problems.push(`${pair.id}: accepted by the front desk, so expected.json must be a leave-alone pair with no change`);
      }
    } else {
      const [, file, ...rest] = pairAnswer.split(':');
      const messageId = rest.join(':');
      const message = exp.message;
      const id = message === undefined ? 'none' : (misnamedRefusalIds.get(message) ?? `unexpected:${JSON.stringify(message)}`);
      if (exp.outcome !== 'refuse' || exp.file !== file || id !== messageId) {
        problems.push(`${pair.id}: expected.json says ${exp.outcome}/${exp.file}/${id}, the front desk says ${pairAnswer}`);
      }
    }
  }
  const expectedCount = names.length - 4; // the four own-ending controls are not misnamed cases
  if (found.length !== expectedCount) {
    problems.push(`the answer key holds ${found.length} misnamed pairs, the matrix has ${expectedCount} misnamed lines`);
  }
  return problems;
}

// Report.
console.log('\nScored pairs:');
let totalMissed = 0;
let totalFalse = 0;
for (const r of results.filter((x) => x.status === undefined)) {
  const ok = r.missed === 0 && r.falseAlarms === 0 && r.notes.length === 0;
  totalMissed += r.missed;
  totalFalse += r.falseAlarms;
  if (!ok) failed = true;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${r.id.padEnd(34)} missed ${r.missed}  false alarms ${r.falseAlarms}${r.kind === 'leave-alone' ? '  (leave-alone)' : ''}${SLOW ? `  ${r.seconds.toFixed(1)} s` : ''}`);
  for (const n of r.notes) console.log(`          ${n}`);
}
const slowLeft = results.filter((x) => x.status === 'slow');
if (slowLeft.length) console.log(`\nSlow pairs, scored by npm run eval:slow: ${slowLeft.map((x) => x.id).join(', ')}`);
const later = results.filter((x) => x.status === 'later');
console.log(`\nNot scored yet: ${later.length} pairs`);
for (const stage of [...new Set(later.map((x) => x.reason))].sort((a, b) => (parseInt(a.slice(6)) || 0) - (parseInt(b.slice(6)) || 0))) {
  const ids = later.filter((x) => x.reason === stage).map((x) => x.id);
  console.log(`  ${stage} (${ids.length}): ${ids.join(', ')}`);
}

// The scored set may only grow (answer-key/scored.json).
const scoredNow = new Set(results.filter((x) => x.status === undefined).map((x) => x.id));
for (const id of mustScore) {
  if (!scoredNow.has(id)) { failed = true; console.log(`  FAIL  ${id} is listed in ${SLOW ? 'scored-slow.json' : 'scored.json'} but was not scored`); }
}
for (const id of scoredNow) {
  if (!mustScore.has(id)) { failed = true; console.log(`  FAIL  ${id} is now scored: add it to answer-key/scored.json`); }
}

if (SLOW) console.log(`\nTime: ${results.reduce((t, r) => t + (r.seconds ?? 0), 0).toFixed(1)} s`);

// The misnamed pairs of Stage 13 Part H against the engine's own matrix test.
const misnamedPairs = index.pairs.filter((pair) => pair.id.startsWith('misnamed-')).length;
const misnamedProblems = await checkMisnamedPairs();
for (const problem of misnamedProblems) {
  failed = true;
  console.log(`  FAIL  ${problem}`);
}
console.log(`\nMisnamed pairs: ${misnamedPairs - misnamedProblems.length} of ${misnamedPairs} agree with `
  + 'misnamedFiles.test.ts line for line');

console.log(`\nMissed changes: ${totalMissed}   False alarms: ${totalFalse}   (${scoredNow.size} ${SLOW ? 'slow ' : ''}pairs scored)`);

// The reading engine is let go before the run ends (PRV-6).
await ocrEngine.close();

if (failed) {
  console.log('\nEVAL FAILED');
  process.exit(1);
}
