// Proves the switch shortcut (Stage 10 Part D, SPEC decision 190) on every pair of the answer key
// that is text, Markdown, Word or PDF, and for every combination of the switches: the hidden counts
// and the cards of the comparison again are EXACTLY what the definition gives.
//
// The definition (SPEC decision 170 (b)): for each switch that is on, the number of change cards of
// the comparison with that one switch turned off and every other option as it is, less the number of
// change cards of the comparison with the options as given, never below 0.
//
// This is a hand-run check: it makes thousands of comparisons and takes a while, so it is not part
// of `npm run check` (the hook). Run it by hand:
//
//   node scripts/check-switch-shortcut.mjs
//   node scripts/check-switch-shortcut.mjs --only pdf
//
// It prints one line per pair and a summary: the pairs, the combinations and the differences. It
// exits 1 when a pair differs (the shortcut is then wrong for that pair).
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { compareFiles, hiddenCounts, SWITCHES } from '../packages/engine/src/compare.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const PAIRS = join(ROOT, 'answer-key/pairs');
const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const only = option('--only', '');

/** Every combination of the switches: all sixteen of them. */
const COMBINATIONS = [];
for (let mask = 0; mask < 16; mask++) {
  const options = {};
  SWITCHES.forEach((name, k) => { if (mask & (1 << k)) options[name] = true; });
  COMBINATIONS.push(options);
}

/**
 * The pairs that wait for a limit and are scored by `npm run eval:slow` (a Markdown file of a
 * million "[a]" takes the reader over a minute): they are left out here, and the script says so.
 */
const SLOW = new Set(JSON.parse(readFileSync(join(PAIRS, '..', 'scored-slow.json'), 'utf8')).pairs);

/** The pairs of a format: the folder holds old.<ext> and new.<ext>. */
const pairsOf = (format) => {
  const out = [];
  for (const id of readdirSync(PAIRS).sort()) {
    const dir = join(PAIRS, id);
    if (!existsSync(join(dir, 'expected.json'))) continue;
    if (SLOW.has(id)) { console.log(`${id}: left out (it waits for the reading limit; npm run eval:slow scores it)`); continue; }
    const expected = JSON.parse(readFileSync(join(dir, 'expected.json'), 'utf8'));
    const ext = expected.files.old.name.slice(expected.files.old.name.lastIndexOf('.') + 1);
    if (ext !== format) continue;
    const read = (side) => ({
      name: expected.files[side].name,
      bytes: new Uint8Array(readFileSync(join(dir, expected.files[side].name))),
    });
    out.push({ id, old: read('old'), new: read('new') });
  }
  return out;
};

/** A fresh copy of a file, so that a comparison again cannot change what another comparison reads. */
const copy = (file) => ({ name: file.name, bytes: file.bytes.slice() });

/** The number of change cards of a comparison. */
const count = (outcome) => outcome.kind === 'result' ? outcome.changes.length : 0;

/**
 * The definition of the hidden counts, computed from fresh comparisons: for each switch that is on,
 * the cards of the comparison with that one switch off, less the cards shown, never below 0.
 */
async function definition(old, neu, options) {
  const shown = count(await compareFiles(copy(old), copy(neu), options));
  const out = {};
  for (const name of SWITCHES) {
    if (options[name] !== true) continue;
    const without = { ...options };
    delete without[name];
    out[name] = Math.max(0, count(await compareFiles(copy(old), copy(neu), without)) - shown);
  }
  return out;
}

let checked = 0;
let combinations = 0;
let differences = 0;
const started = Date.now();
for (const format of ['txt', 'md', 'docx', 'pdf']) {
  if (only && only !== format) continue;
  for (const pair of pairsOf(format)) {
    const at = Date.now();
    let recompare = undefined;
    const first = await compareFiles(copy(pair.old), copy(pair.new), {}, { onRecompare: (r) => { recompare = r; } });
    if (!recompare) { console.log(`${pair.id}: nothing is kept (${first.kind}): nothing to check`); continue; }
    let wrong = 0;
    for (const options of COMBINATIONS) {
      combinations += 1;
      // The new way: the comparison again from the kept files, and the hidden counts with it.
      const again = await recompare(options);
      const shown = count(again);
      const hidden = await hiddenCounts(recompare, options, shown);
      // The old way: the definition, from fresh comparisons.
      const wanted = await definition(pair.old, pair.new, options);
      let same = true;
      try {
        assert.deepStrictEqual(hidden, wanted);
        if (again.kind === 'result') {
          const fresh = await compareFiles(copy(pair.old), copy(pair.new), options);
          assert.deepStrictEqual(again.changes, fresh.kind === 'result' ? fresh.changes : []);
        }
      } catch {
        same = false;
        wrong += 1;
        differences += 1;
        console.log(`  DIFFERENT ${pair.id} ${JSON.stringify(options)}: the new way ${JSON.stringify(hidden)}, the definition ${JSON.stringify(wanted)}`);
      }
      if (!same) continue;
    }
    checked += 1;
    console.log(`${pair.id}: ${COMBINATIONS.length} combinations, ${wrong} differences, ${((Date.now() - at) / 1000).toFixed(1)} s`);
  }
}
console.log(`\npairs checked: ${checked}, combinations: ${combinations}, differences: ${differences}, ${((Date.now() - started) / 1000).toFixed(0)} s`);
process.exit(differences ? 1 : 0);
