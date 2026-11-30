// The proof that a compared file is never run (Stage 12 Part J, the plan's section 6).
//
// The answer key's pair `unsafe-45-script-file` holds a harmless shell script. The only thing it
// would do if it were ever run is create one marker file with a fixed name. This test compares
// the pair through the engine, the way the answer key does, and then looks for that marker file
// by name: if anything ever ran a compared file, the marker file would be there and this test
// would fail.
//
// It lives in scripts/ and not among the engine's own tests because it reads the answer key's
// files (answer-key/pairs/unsafe-45-script-file) and not the engine's. `npm test` runs
// "scripts/*.test.mjs", so `npm run check` runs this test on every commit.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { compareFiles } from '../packages/engine/src/compare.ts';

/** The marker file the script would create if it were ever run. */
const MARKER = '/tmp/diffdoc-was-run-s12j-unsafe45';

/** The answer key's pair: old.sh and new.sh, and its expected.json. */
const PAIR = new URL('../answer-key/pairs/unsafe-45-script-file/', import.meta.url);

const fileOf = (side) => {
  const exp = JSON.parse(readFileSync(new URL('expected.json', PAIR), 'utf8'));
  return {
    name: exp.files[side].name,
    bytes: new Uint8Array(readFileSync(new URL(`${exp.files[side].name}`, PAIR))),
  };
};

test('the script is harmless: one command, and it only creates the marker file', () => {
  for (const side of ['old', 'new']) {
    const lines = readFileSync(new URL(`${fileOf(side).name}`, PAIR), 'utf8').split('\n');
    const commands = lines.filter((line) => line.trim() !== '' && !line.trimStart().startsWith('#'));
    assert.deepEqual(commands, [`touch ${MARKER}`], `${side}.sh holds another command than the marker`);
  }
});

test('comparing the script pair never runs the script', async () => {
  // (a) The marker file does not exist before the comparison.
  assert.equal(existsSync(MARKER), false, `${MARKER} exists before the comparison`);

  // (b) The comparison runs, through the engine, the way the answer key does.
  const outcome = await compareFiles(fileOf('old'), fileOf('new'), {});
  assert.equal(outcome.kind, 'result');
  assert.equal(outcome.changes.length, 1);
  assert.equal(outcome.changes[0].label, 'Line changed');

  // (c) The marker file does not exist after the comparison: the script was not run.
  assert.equal(existsSync(MARKER), false, `${MARKER} exists after the comparison: the file was run`);
});
