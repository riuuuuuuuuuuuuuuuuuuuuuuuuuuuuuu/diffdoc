// Proves that the engine's trim gives EXACTLY the same cards as before it (Stage 12 Part J,
// round 3, the owner's answer 12.31).
//
// The trim (packages/engine/src/compare/words.ts) takes the common start and the common end of
// two blocks off before the word diff, cut back to a token boundary, and diffs only the middle.
// The cards must be exactly the same as before, for every pair of the answer key that the text,
// the Markdown, the line and the Word readers read, and for every combination of the switches.
//
// The check holds the word diff **as it was before the trim** (the copy below) and compares it
// with the engine's own, card by card: for every card of every comparison, the words the card
// shows must be exactly the same.
//
// This is a hand-run check: it makes thousands of comparisons and takes a while, so it is not
// part of `npm run check` (the hook). Run it by hand:
//
//   node scripts/check-trim-same.mjs
//
// It prints the pairs, the combinations, the runs and the differences. It exits 1 when a card
// differs (the trim is then wrong for that pair).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffArrays } from 'diff';
import { checkFiles } from '../packages/engine/src/index.ts';
import { compareFiles, SWITCHES } from '../packages/engine/src/compare.ts';
import { tokenize } from '../packages/engine/src/compare/words.ts';
import { markBetweenDigits, normalizeText } from '../packages/engine/src/compare/options.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const KEY = join(ROOT, 'answer-key');
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const only = option('--only', '');

// ---------------------------------------------------------------------------
// The word diff as it was before the trim (Stage 12 Part J, round 3). This is the algorithm the
// engine had before `packages/engine/src/compare/words.ts` was changed: the whole text is
// tokenised, the tokens are diffed, and the parts are put together.
// ---------------------------------------------------------------------------

const DIGIT_MARK = '\u0002';

function items(text, options) {
  const tokens = tokenize(text);
  return tokens.map((token, at) => {
    const betweenDigits = options.ignorePunctuation && (token === '.' || token === ',')
      && markBetweenDigits(tokens[at - 1] ?? '', tokens[at + 1] ?? '');
    return { token, key: betweenDigits ? `${DIGIT_MARK}${token}` : normalizeText(token, options) };
  });
}

/**
 * An inserted or removed run can often sit in several places with the same result: the run is
 * slid so that a new line is marked as a whole line and its unchanged neighbours not at all.
 */
function alignToLines(parts, k) {
  const part = parts[k];
  const before = parts[k - 1];
  const after = parts[k + 1];
  if (!part.text.includes('\n') || (before && before.op !== 'same') || (after && after.op !== 'same')) return part;
  const prev = before?.text ?? '';
  const next = after?.text ?? '';
  const whole = (text, prevText, nextText) =>
    ((prevText === '' || prevText.endsWith('\n')) && text.endsWith('\n'))
    || (text.startsWith('\n') && (nextText === '' || nextText.startsWith('\n')));
  if (whole(part.text, prev, next)) return part;
  for (let s = 1; s <= Math.min(prev.length, part.text.length - 1); s++) {
    const tail = prev.slice(-s);
    if (!prev.endsWith(tail)) break;
    const text = tail + part.text.slice(0, -s);
    if (whole(text, prev.slice(0, -s), tail + next)) return slide(parts, k, text, prev.slice(0, -s), tail + next);
  }
  for (let s = 1; s <= Math.min(next.length, part.text.length - 1); s++) {
    const head = next.slice(0, s);
    if (!next.startsWith(head)) break;
    const text = part.text.slice(s) + head;
    if (whole(text, prev + head, next.slice(s))) return slide(parts, k, text, prev + head, next.slice(s));
  }
  return part;
}

function slide(parts, k, text, prev, next) {
  const out = parts.map((p) => ({ ...p }));
  if (out[k - 1]) out[k - 1] = { op: 'same', text: prev };
  if (out[k + 1]) out[k + 1] = { op: 'same', text: next };
  return { op: out[k].op, text };
}

/** The word diff as it was before the trim. */
function diffWordsBefore(oldText, newText, options) {
  const parts = [];
  for (const change of diffArrays(items(oldText, options), items(newText, options), { comparator: (a, b) => a.key === b.key })) {
    const op = change.added ? 'added' : change.removed ? 'removed' : 'same';
    const text = change.value.map((item) => item.token).join('');
    const last = parts.at(-1);
    if (last && last.op === op) parts[parts.length - 1] = { op, text: last.text + text };
    else parts.push({ op, text });
  }
  for (let k = 0; k < parts.length; k++) if (parts[k].op !== 'same') parts[k] = alignToLines(parts, k);
  return parts.filter((p) => p.text !== '');
}

// ---------------------------------------------------------------------------
// The pairs, the combinations and the comparison.
// ---------------------------------------------------------------------------

/** Every combination of the switches: all sixteen of them. */
const COMBINATIONS = [];
for (let mask = 0; mask < 16; mask++) {
  const options = {};
  SWITCHES.forEach((name, k) => { if (mask & (1 << k)) options[name] = true; });
  COMBINATIONS.push(options);
}

/**
 * The pairs that wait for a limit and are scored by `npm run eval:slow` (a Markdown file of a
 * million "[a]" takes the reader over a minute): they are left out here, the way
 * scripts/check-switch-shortcut.mjs leaves them out.
 */
const SLOW = new Set(JSON.parse(readFileSync(join(KEY, 'scored-slow.json'), 'utf8')).pairs);

/** The formats the trim touches: the text, the Markdown, the line and the Word readers. */
const WANTED = new Set(['txt', 'md', 'code', 'docx']);

/** The pairs of those formats, with their two files. */
const pairsOf = () => {
  const index = JSON.parse(readFileSync(join(KEY, 'index.json'), 'utf8'));
  const out = [];
  for (const pair of index.pairs) {
    if (only && !pair.id.startsWith(only)) continue;
    const expected = JSON.parse(readFileSync(join(KEY, pair.expected), 'utf8'));
    const read = (side) => ({
      name: expected.files[side].name,
      bytes: new Uint8Array(readFileSync(join(KEY, `pairs/${pair.id}/${expected.files[side].name}`))),
    });
    if (SLOW.has(pair.id)) { console.log(`${pair.id}: left out (it waits for the reading limit; npm run eval:slow scores it)`); continue; }
    const old = read('old');
    const neu = read('new');
    const intake = checkFiles(old, neu);
    if (intake.kind !== 'accepted') continue;
    if (!WANTED.has(intake.old)) continue;
    out.push({ id: pair.id, old, new: neu });
  }
  return out;
};

/** A fresh copy of a file, so that a comparison again cannot change what another comparison reads. */
const copy = (file) => ({ name: file.name, bytes: file.bytes.slice() });

const pairs = pairsOf();
console.log(`the pairs of the text, Markdown, code and Word families: ${pairs.length}`);
console.log(`the combinations of the switches: ${COMBINATIONS.length}`);

let runs = 0;
let cards = 0;
let differences = 0;
for (const pair of pairs) {
  console.log(`${pair.id}: ${COMBINATIONS.length} combinations`);
  for (const options of COMBINATIONS) {
    const outcome = await compareFiles(copy(pair.old), copy(pair.new), options);
    runs += 1;
    if (outcome.kind !== 'result') continue;
    for (const card of outcome.changes) {
      const words = card.detail?.words;
      if (!words || card.oldValue === undefined || card.newValue === undefined) continue;
      cards += 1;
      const before = diffWordsBefore(card.oldValue, card.newValue, options);
      if (JSON.stringify(before) !== JSON.stringify(words)) {
        differences += 1;
        if (differences <= 5) {
          console.log(`DIFFERENT: ${pair.id} with ${JSON.stringify(options)}: ${card.label}`);
          console.log(`  before the trim: ${JSON.stringify(before).slice(0, 400)}`);
          console.log(`  with the trim:   ${JSON.stringify(words).slice(0, 400)}`);
        }
      }
    }
  }
}

console.log(`the runs: ${runs} | the cards: ${cards} | the differences: ${differences}`);
if (differences) process.exit(1);
