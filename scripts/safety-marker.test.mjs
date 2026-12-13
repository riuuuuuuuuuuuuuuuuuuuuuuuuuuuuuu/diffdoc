// The proof that a compared file is never run (Stage 12 Part J, the plan's section 6; Stage 13 Part I,
// the plan's section 5).
//
// The answer key's pair `unsafe-45-script-file` holds a harmless shell script. The only thing it
// would do if it were ever run is create one marker file with a fixed name. This test compares
// the pair through the engine, the way the answer key does, and then looks for that marker file
// by name: if anything ever ran a compared file, the marker file would be there and this test
// would fail.
//
// Stage 13 Part I adds the three pairs of the new formats that carry a harmless payload of the
// same kind (`unsafe-50-odt-script-part`, `unsafe-54-rtf-object` and
// `unsafe-60-doc-macro-storage`) and a second proof for all three: no child process is started
// while the pair is compared. The watch is threefold: Node's own `child_process` module is
// replaced for this process by one whose seven functions record the call and throw, Node's
// `child_process` diagnostics channel is watched, and the process's children in `/proc` are read
// before and after.
//
// It lives in scripts/ and not among the engine's own tests because it reads the answer key's
// files (answer-key/pairs/unsafe-45-script-file and the three new pairs) and not the engine's.
// `npm test` runs "scripts/*.test.mjs", so `npm run check` runs this test on every commit.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import diagnosticsChannel from 'node:diagnostics_channel';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { inflateRawSync } from 'node:zlib';

/** The marker file the script would create if it were ever run. */
const MARKER = '/tmp/diffdoc-was-run-s12j-unsafe45';

/** The answer key's pair: old.sh and new.sh, and its expected.json. */
const PAIR = new URL('../answer-key/pairs/unsafe-45-script-file/', import.meta.url);

/** Every call of a `child_process` function since the watch began. */
const childProcessCalls = [];
globalThis.__diffdocChildProcessCalls = childProcessCalls;

/** The seven functions of `node:child_process` that start a process. */
const CHILD_PROCESS_FUNCTIONS = ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork'];

// The hook is registered before the engine is imported, so a module of the engine that asked for
// `child_process` would get the watched one. A named import, a default import and `createRequire`
// all go through it.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'node:child_process' || specifier === 'child_process') return { url: 'node:child_process', shortCircuit: true };
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url !== 'node:child_process') return nextLoad(url, context);
    const lines = CHILD_PROCESS_FUNCTIONS.map((name) => `const ${name} = (...args) => { globalThis.__diffdocChildProcessCalls.push(${JSON.stringify(name)}); throw new Error('child_process.' + ${JSON.stringify(name)} + ' was called'); };`);
    return {
      format: 'module',
      shortCircuit: true,
      source: `${lines.join('\n')}\nexport { ${CHILD_PROCESS_FUNCTIONS.join(', ')} };\nexport default { ${CHILD_PROCESS_FUNCTIONS.join(', ')} };\n`,
    };
  },
});

/** The messages of Node's own `child_process` diagnostics channel: a second net. */
const spawned = [];
const spawnedChannel = diagnosticsChannel.channel('child_process');
spawnedChannel.subscribe((message) => { spawned.push(message); });

/** The children of this process, from /proc; undefined when the system cannot tell. */
function childPids() {
  if (process.platform !== 'linux') return undefined;
  const pids = [];
  let read = 0;
  for (const task of readdirSync('/proc/self/task')) {
    try {
      pids.push(...readFileSync(`/proc/self/task/${task}/children`, 'utf8').trim().split(/\s+/).filter(Boolean));
      read++;
    } catch { /* the task ended, or the system has no such file */ }
  }
  return read > 0 ? pids.sort() : undefined;
}

const { compareFiles } = await import('../packages/engine/src/compare.ts');
const { formatLocation } = await import('../packages/engine/src/model/location.ts');

const fileOf = (pair, side) => {
  const exp = JSON.parse(readFileSync(new URL('expected.json', pair), 'utf8'));
  return {
    name: exp.files[side].name,
    bytes: new Uint8Array(readFileSync(new URL(`${exp.files[side].name}`, pair))),
  };
};

/** The parts of a zip file: every local file header, its name and its bytes, inflated. */
function zipParts(bytes) {
  const parts = [];
  for (let at = 0; at + 30 <= bytes.length; at++) {
    if (bytes[at] !== 0x50 || bytes[at + 1] !== 0x4b || bytes[at + 2] !== 3 || bytes[at + 3] !== 4) continue;
    const method = bytes.readUInt16LE(at + 8);
    const size = bytes.readUInt32LE(at + 18);
    const nameLength = bytes.readUInt16LE(at + 26);
    const extraLength = bytes.readUInt16LE(at + 28);
    const start = at + 30 + nameLength + extraLength;
    const data = bytes.subarray(start, start + size);
    parts.push({
      name: bytes.subarray(at + 30, at + 30 + nameLength).toString('latin1'),
      data: method === 8 ? inflateRawSync(data) : Buffer.from(data),
    });
    at = start + size - 1;
  }
  return parts;
}

/** The bytes of an RTF file's `\objdata` group, decoded from their hexadecimal. */
function rtfObjectData(bytes) {
  const text = Buffer.from(bytes).toString('latin1');
  const start = text.indexOf('\\objdata');
  const end = text.indexOf('}', start);
  return Buffer.from(text.slice(start + 8, end).replace(/[^0-9a-fA-F]/g, ''), 'hex');
}

const printableRuns = (bytes) => Buffer.from(bytes).toString('latin1').match(/[ -~]{4,}/g) ?? [];
const codeLines = (text) => text.split('\n').filter((line) => line.trim() !== '' && !line.trimStart().startsWith('#'));

/**
 * The three pairs of Stage 13 Part I: the marker file the payload would create, the one command
 * the payload holds, and the commands the test finds in the file.
 */
const NEW_PAIRS = [
  {
    id: 'unsafe-50-odt-script-part',
    marker: '/tmp/diffdoc-was-run-s13h-unsafe50',
    command: `open('/tmp/diffdoc-was-run-s13h-unsafe50', "w").close()`,
    commandsIn: (bytes) => zipParts(Buffer.from(bytes)).filter((part) => part.name === 'Scripts/macro.py').flatMap((part) => codeLines(part.data.toString('latin1'))),
  },
  {
    id: 'unsafe-54-rtf-object',
    marker: '/tmp/diffdoc-was-run-s13h-unsafe54',
    command: 'touch /tmp/diffdoc-was-run-s13h-unsafe54',
    commandsIn: (bytes) => printableRuns(rtfObjectData(bytes)),
  },
  {
    id: 'unsafe-60-doc-macro-storage',
    marker: '/tmp/diffdoc-was-run-s13h-unsafe60',
    command: 'touch /tmp/diffdoc-was-run-s13h-unsafe60',
    commandsIn: (bytes) => printableRuns(bytes).filter((run) => run.includes('/tmp/diffdoc-was-run-s13h-unsafe60')),
  },
];

test('the watch is live: a child process started on purpose is caught', async () => {
  const childProcess = await import('node:child_process');
  for (const name of CHILD_PROCESS_FUNCTIONS) {
    assert.throws(() => childProcess[name]('true'), new RegExp(`^Error: child_process\\.${name} was called$`), `${name} was not watched`);
    assert.equal(childProcessCalls.at(-1), name, `${name} was not recorded`);
  }
  assert.deepEqual(childProcessCalls, CHILD_PROCESS_FUNCTIONS);
  assert.deepEqual(spawned, [], 'a process was started although every call threw');

  spawnedChannel.publish({ process: 'a message of the test itself' });
  assert.equal(spawned.length, 1, 'the diagnostics channel is not watched');
  childProcessCalls.length = 0;
  spawned.length = 0;
});

test('the script is harmless: one command, and it only creates the marker file', () => {
  for (const side of ['old', 'new']) {
    const lines = readFileSync(new URL(`${fileOf(PAIR, side).name}`, PAIR), 'utf8').split('\n');
    const commands = lines.filter((line) => line.trim() !== '' && !line.trimStart().startsWith('#'));
    assert.deepEqual(commands, [`touch ${MARKER}`], `${side}.sh holds another command than the marker`);
  }
});

test('comparing the script pair never runs the script', async () => {
  // (a) The marker file does not exist before the comparison.
  assert.equal(existsSync(MARKER), false, `${MARKER} exists before the comparison`);

  // (b) The comparison runs, through the engine, the way the answer key does.
  const outcome = await compareFiles(fileOf(PAIR, 'old'), fileOf(PAIR, 'new'), {});
  assert.equal(outcome.kind, 'result');
  assert.equal(outcome.changes.length, 1);
  assert.equal(outcome.changes[0].label, 'Line changed');

  // (c) The marker file does not exist after the comparison: the script was not run.
  assert.equal(existsSync(MARKER), false, `${MARKER} exists after the comparison: the file was run`);
});

for (const pair of NEW_PAIRS) {
  const dir = new URL(`../answer-key/pairs/${pair.id}/`, import.meta.url);

  test(`the payload of ${pair.id} is harmless: one command, and it only creates the marker file`, () => {
    for (const side of ['old', 'new']) {
      assert.deepEqual(pair.commandsIn(fileOf(dir, side).bytes), [pair.command], `${side} holds another command than the marker`);
    }
  });

  test(`comparing ${pair.id} never runs its payload and starts no child process`, async () => {
    // (a) The marker file does not exist before the comparison, and the process has the children it has.
    assert.equal(existsSync(pair.marker), false, `${pair.marker} exists before the comparison`);
    const childrenBefore = childPids();

    // (b) The comparison runs through compareFiles, which runs the front desk first.
    const outcome = await compareFiles(fileOf(dir, 'old'), fileOf(dir, 'new'), {});
    assert.equal(outcome.kind, 'result');
    const expected = JSON.parse(readFileSync(new URL('expected.json', dir), 'utf8'));
    assert.deepEqual(
      outcome.changes.map((change) => `${change.label} @ ${formatLocation(change.location)}`),
      expected.changes.map((change) => `${change.label} @ ${change.location}`),
    );

    // (c) No child process was started.
    assert.deepEqual(childProcessCalls, [], `a child process was started during the comparison: ${childProcessCalls.join(', ')}`);
    assert.deepEqual(spawned, [], 'Node reported a spawned process during the comparison');
    if (childrenBefore !== undefined) assert.deepEqual(childPids(), childrenBefore, 'the process has other children after the comparison');

    // (d) The marker file does not exist after the comparison: the payload was not run.
    assert.equal(existsSync(pair.marker), false, `${pair.marker} exists after the comparison: the file was run`);
  });
}
