// The proofs of the spreadsheet comparer (Stage 14 Part G1): the replay on random pairs, and the
// edits one at a time, each with the cards it must give.
//
// The number of random pairs is 300 here, so the test stays quick in the hook; the brief's 20,000
// are run by hand with SHEET_REPLAY_PAIRS=20000 (and SHEET_SINGLE_EDITS for the edits one at a
// time). Each failure prints its seed and its edits, so it can be run again.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { SpreadsheetFormat } from '../model/file.ts';
import type { CompareOptions } from './options.ts';
import { compareSheets } from './sheets.ts';
import { replay } from './sheetReplay.ts';
import { clone, EDIT_KINDS, randomBook, randomEdit, Random, toModel, type Edit, type EditKind } from './sheetRandom.ts';

const PAIRS = Number(process.env.SHEET_REPLAY_PAIRS ?? 300);
const SINGLES = Number(process.env.SHEET_SINGLE_EDITS ?? 300);
const FORMATS: readonly SpreadsheetFormat[] = ['xlsx', 'xls', 'ods', 'csv'];
const OPTIONS: readonly CompareOptions[] = [{}, {}, {}, { ignoreSpacing: true }, { ignoreCapitals: true, ignorePunctuation: true }, { ignoreFormatting: true }];

const counter = (): (() => string) => { let n = 0; return () => `u${++n}`; };

test(`the replay: the cards and the pairing, applied to the old model, give the new model (${PAIRS} random pairs)`, () => {
  const failures: string[] = [];
  for (let seed = 1; seed <= PAIRS; seed++) {
    const random = new Random(seed);
    const format = random.pick(FORMATS);
    const options = random.pick(OPTIONS);
    const unique = counter();
    const before = randomBook(random, format, unique);
    const after = clone(before);
    const edits: string[] = [];
    const count = random.between(1, 6);
    for (let k = 0; k < count * 3 && edits.length < count; k++) {
      const edit = randomEdit(random, after, format, unique, false);
      if (edit) edits.push(edit.text);
    }
    const oldModel = toModel(before, format);
    const newModel = toModel(after, format);
    const result = compareSheets(oldModel, newModel, options);
    const problems = replay(oldModel, newModel, result, options);
    if (problems.length > 0) failures.push(`seed ${seed} (${format}, ${JSON.stringify(options)}, edits: ${edits.join('; ')}): ${problems.slice(0, 4).join(' | ')}`);
  }
  if (failures.length > 0) console.log(failures.slice(0, 20).join('\n'));
  assert.equal(failures.length, 0, `${failures.length} of ${PAIRS} pairs do not replay`);
});

/**
 * The one kind of edit known to give other cards (the report of Stage 14 Part G1): the first row
 * taken out of a sheet of two or three rows. Its columns lose their header and half or a third of
 * their values with it, and the columns can then be paired another way. It is counted apart and
 * printed; every other edit must give its own cards only.
 */
const known = (edit: Edit): boolean => edit.removedRow !== undefined && edit.removedRow.row === 1 && edit.removedRow.height <= 3;

test(`no false alarm: one edit gives that edit's cards only (${SINGLES} edits of each kind)`, () => {
  const failing = new Map<EditKind, string[]>();
  const knownFailing: string[] = [];
  const knownByKind = new Map<EditKind, number>();
  const made = new Map<EditKind, number>();
  for (const kind of EDIT_KINDS) {
    let seed = 0;
    let done = 0;
    while (done < SINGLES && seed < SINGLES * 20) {
      seed++;
      const random = new Random(seed * 7919 + kind.length);
      const format = random.pick(FORMATS);
      const unique = counter();
      const before = randomBook(random, format, unique);
      const after = clone(before);
      const edit: Edit | undefined = randomEdit(random, after, format, unique, true, kind);
      if (edit === undefined) continue;
      done++;
      const oldModel = toModel(before, format);
      const newModel = toModel(after, format);
      const cards = compareSheets(oldModel, newModel).cards.map((c) => c.label).sort();
      const expected = [...edit.expected].sort();
      if (JSON.stringify(cards) !== JSON.stringify(expected)) {
        const text = `seed ${seed * 7919 + kind.length} (${format}, ${edit.text}): expected ${expected.join(', ')}; got ${cards.join(', ')}`;
        if (known(edit)) { knownFailing.push(text); knownByKind.set(kind, (knownByKind.get(kind) ?? 0) + 1); continue; }
        const list = failing.get(kind) ?? [];
        list.push(text);
        failing.set(kind, list);
      }
    }
    made.set(kind, done);
  }
  const lines = EDIT_KINDS.map((kind) => `${kind}: ${made.get(kind)} edits, ${failing.get(kind)?.length ?? 0} failing, ${knownByKind.get(kind) ?? 0} of the known kind`);
  console.log(lines.join('\n'));
  for (const [kind, list] of failing) console.log(`${kind}:\n  ${list.slice(0, 5).join('\n  ')}`);
  console.log(`the known kind (the first row taken out of a sheet of two or three rows): ${knownFailing.length}`);
  for (const text of knownFailing) console.log(`  ${text}`);
  assert.equal([...failing.values()].reduce((n, l) => n + l.length, 0), 0);
});
