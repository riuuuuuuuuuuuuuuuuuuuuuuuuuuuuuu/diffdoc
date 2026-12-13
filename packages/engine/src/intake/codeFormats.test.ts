// Stage 12 Part C: the catalogue of the Text & Code family (the plan's section 4)
// and the front desk's use of it.
//
// The first test reads the plan itself and compares its tables with the table in
// codeFormats.ts, so the two can never drift apart: every ending and every whole
// name of section 4 must be in the table, exactly once, with the class and the
// reader the plan gives it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CODE_FORMATS, CODE_GROUPS, entryForFile, pairReader,
  type CodeClass, type CodeEnding, type CodeName, type CodeReader,
} from './codeFormats.ts';
import { extensionOf } from './detect.ts';
import { checkFiles } from './intake.ts';
import { compareFiles } from '../compare.ts';

const PLAN = new URL('../../../../docs/STAGE12_PLAN.md', import.meta.url);
const bytes = (s: string) => new TextEncoder().encode(s);
const COMPARES = 'It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.';

// ------------------------------------------------------------------ the plan's section 4

interface PlanEntry {
  readonly label: string;
  readonly cls: CodeClass;
  readonly reader: CodeReader;
  readonly group: number;
}

/** A label cell without its backticks. The stars of a pattern (`*.prompt.md`) are part of it. */
const plain = (cell: string) => cell.replace(/`/g, '').trim();

const planClass = (cell: string): CodeClass => {
  const found = /\(([123])\)/.exec(cell);
  assert.ok(found, `the plan's class cell: "${cell}"`);
  return Number(found[1]) as CodeClass;
};

const planReader = (cell: string): CodeReader => {
  if (cell.includes('TXT reader')) return 'txt';
  if (cell.includes('Markdown reader')) return 'md';
  if (cell.includes('line reader')) return 'line';
  return assert.fail(`the plan's reader cell: "${cell}"`);
};

/** Every entry of the plan's section 4, in the plan's order. */
function planEntries(): PlanEntry[] {
  const plan = readFileSync(PLAN, 'utf8');
  const from = plan.indexOf('## 4. (b) The catalogue');
  const to = plan.indexOf('## 5. (c) How a file is recognised');
  assert.ok(from >= 0 && to > from, 'the plan holds section 4');
  const section = plan.slice(from, to);
  assert.ok(
    section.includes('All of these are **(3): the line reader**.'),
    'the plan says of group 3 that all of them are class (3), the line reader',
  );
  const out: PlanEntry[] = [];
  let group = 0;
  let columns = 0;
  for (const line of section.split('\n')) {
    const heading = /^###\s+Group\s+(\d+):/.exec(line);
    if (heading) {
      group = Number(heading[1]);
      continue;
    }
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    if (cells[0] === 'Ending' || cells[0] === 'Ending or name') {
      columns = cells.length;
      continue;
    }
    if (cells.every((cell) => cell === '' || /^-+$/.test(cell))) continue;
    if (columns === 6) {
      // Group 3's table: three (ending, note) pairs a row, and the class and the
      // reader are in the text above the table.
      for (let i = 0; i < 6; i += 2) {
        const label = plain(cells[i] ?? '');
        if (!label) continue;
        out.push({ label, cls: 3, reader: 'line', group });
      }
      continue;
    }
    const label = plain(cells[0] ?? '');
    if (!label) continue;
    out.push({ label, cls: planClass(cells[1] ?? ''), reader: planReader(cells[2] ?? ''), group });
  }
  return out;
}

test('every ending and every name of section 4 is in the table, with the class and the reader the plan gives it', () => {
  const plan = planEntries();
  const code = CODE_FORMATS.map((entry) => ({
    label: entry.label, cls: entry.cls, reader: entry.reader, group: entry.group,
  }));
  assert.deepEqual(code.map((entry) => entry.label), plan.map((entry) => entry.label));
  for (const [at, entry] of plan.entries()) {
    const mine = code[at]!;
    assert.equal(mine.cls, entry.cls, `${entry.label}: class`);
    assert.equal(mine.reader, entry.reader, `${entry.label}: reader`);
    assert.equal(mine.group, entry.group, `${entry.label}: group`);
  }
  assert.ok(plan.length > 100, `the plan's section 4 holds ${plan.length} entries`);
});

test('no ending and no name is in the table twice', () => {
  const endings = CODE_FORMATS.filter((entry) => entry.key === 'ending').map((entry) => entry.ending);
  const names = CODE_FORMATS.filter((entry) => entry.key === 'name').map((entry) => entry.name);
  const labels = CODE_FORMATS.map((entry) => entry.label);
  for (const [what, list] of [['ending', endings], ['name', names], ['label', labels]] as const) {
    assert.equal(new Set(list).size, list.length, `a ${what} is in the table twice`);
  }
});

test('every entry has a group of the plan and a display name', () => {
  const groups = CODE_GROUPS.map((group) => group.id);
  for (const entry of CODE_FORMATS) {
    assert.ok(groups.includes(entry.group as 1), `${entry.label}: group ${entry.group}`);
    assert.ok(entry.displayName.length > 0, `${entry.label}: display name`);
  }
});

// ------------------------------------------------------------------ the pairing rule

/** The reader the table gives an ending or a name. */
const readerOf = (label: string): CodeReader => {
  const entry = CODE_FORMATS.find((candidate) => candidate.label === label);
  assert.ok(entry, `the table holds ${label}`);
  return entry.reader;
};

test('the pairing rule gives the reader of every row of the plan\'s section 5', () => {
  const rows: readonly (readonly [string, string, CodeReader])[] = [
    ['txt', 'py', 'line'],       // .txt and .py
    ['md', 'txt', 'line'],       // .md and .txt
    ['json', 'txt', 'line'],     // .json and .txt
    ['py', 'js', 'line'],        // .py and .js
    ['txt', 'rst', 'txt'],       // .txt and .rst
    ['md', 'markdown', 'md'],    // .md and .markdown
  ];
  for (const [a, b, want] of rows) {
    assert.equal(pairReader(readerOf(a), readerOf(b)), want, `${a} and ${b}`);
    assert.equal(pairReader(readerOf(b), readerOf(a)), want, `${b} and ${a}`);
  }
});

test('the pairing rule is the owner\'s answer of 2026-11-24, question 12.1, word for word', () => {
  const source = readFileSync(new URL('./codeFormats.ts', import.meta.url), 'utf8');
  assert.ok(
    source.includes('when both files use the same reader, that reader is used; when the two files'),
    'the rule is quoted in the code',
  );
  assert.ok(source.includes('line reader.'), 'the rule is quoted in the code');
});

// ------------------------------------------------------------------ the front desk

test('every class (3) ending is accepted and read by the line reader', async () => {
  const endings = CODE_FORMATS.filter((entry): entry is CodeEnding => entry.key === 'ending' && entry.cls === 3);
  assert.ok(endings.length > 100, `the table holds ${endings.length} class (3) endings`);
  for (const entry of endings) {
    const name = `a.${entry.ending}`;
    const outcome = await compareFiles(
      { name, bytes: bytes('const alpha = 1;\n') },
      { name, bytes: bytes('const alpha = 2;\n') },
    );
    assert.equal(outcome.kind, 'result', name);
    if (outcome.kind !== 'result') continue;
    assert.equal(outcome.fileDetails.old.format, 'code', `${name}: read by the line reader`);
    assert.equal(outcome.changes.length, 1, `${name}: one changed word gives one card`);
    assert.equal(outcome.changes[0]?.label, 'Line changed', `${name}: the card is a Line changed`);
  }
});

test('every class (3) whole name is accepted and read by the line reader', async () => {
  const names = CODE_FORMATS.filter((entry): entry is CodeName => entry.key === 'name' && entry.cls === 3);
  assert.ok(names.length > 0);
  for (const entry of names) {
    const name = entry.name;
    const outcome = await compareFiles(
      { name, bytes: bytes('const alpha = 1;\n') },
      { name, bytes: bytes('const alpha = 2;\n') },
    );
    assert.equal(outcome.kind, 'result', name);
    if (outcome.kind !== 'result') continue;
    assert.equal(outcome.fileDetails.old.format, 'code', `${name}: read by the line reader`);
    assert.equal(outcome.changes.length, 1, `${name}: one changed word gives one card`);
    assert.equal(outcome.changes[0]?.label, 'Line changed', `${name}: the card is a Line changed`);
  }
});

test('every class (2) ending is accepted and read by the TXT reader', async () => {
  const entries = CODE_FORMATS.filter((entry) => entry.cls === 2);
  assert.ok(entries.length > 0);
  for (const entry of entries) {
    const name = entry.key === 'ending'
      ? `a.${entry.ending}`
      : entry.key === 'name' ? entry.name : `a${entry.suffix}`;
    const outcome = await compareFiles(
      { name, bytes: bytes('Alpha line one.\n') },
      { name, bytes: bytes('Alpha line two.\n') },
    );
    assert.equal(outcome.kind, 'result', name);
    if (outcome.kind !== 'result') continue;
    assert.equal(outcome.fileDetails.old.format, 'txt', `${name}: read by the TXT reader`);
    assert.equal(outcome.changes.length, 1, `${name}: one changed word gives one card`);
  }
});

test('a binary file named .rst or .py is damaged', () => {
  const binary = new Uint8Array([1, 0, 2, 3]);
  // .rst is one of ours and is compared as text: bytes that are not text are a
  // damaged file (the rule of probe 8b).
  assert.deepEqual(one('a.rst', binary), {
    kind: 'refused', file: 'old', message: "This file is damaged and couldn't be opened.",
  });
  // .py is one of ours now (Stage 12 Part D): a binary .py file is damaged as well
  // (probe 8 is a binary .py file).
  assert.deepEqual(one('a.py', binary), {
    kind: 'refused', file: 'old', message: "This file is damaged and couldn't be opened.",
  });
});

test('a binary file named .js, .s, .f or .m is damaged', () => {
  const binary = new Uint8Array([1, 0, 2, 3]);
  for (const ending of ['js', 's', 'f', 'm']) {
    assert.deepEqual(one(`a.${ending}`, binary), {
      kind: 'refused', file: 'old', message: "This file is damaged and couldn't be opened.",
    }, ending);
  }
});

test('a whole name with no ending is recognised by its name, and read by the line reader', async () => {
  for (const name of ['Dockerfile', 'Makefile', '.gitignore']) {
    const outcome = await compareFiles(
      { name, bytes: bytes('const alpha = 1;\n') },
      { name, bytes: bytes('const alpha = 2;\n') },
    );
    assert.equal(outcome.kind, 'result', name);
    if (outcome.kind !== 'result') continue;
    assert.equal(outcome.fileDetails.old.format, 'code', `${name}: read by the line reader`);
    assert.equal(outcome.changes[0]?.label, 'Line changed', name);
  }
});

test('CMakeLists.txt is read by the TXT reader: its ending wins', async () => {
  const outcome = await compareFiles(
    { name: 'CMakeLists.txt', bytes: bytes('project(alpha)\n') },
    { name: 'CMakeLists.txt', bytes: bytes('project(beta)\n') },
  );
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  assert.equal(outcome.fileDetails.old.format, 'txt');
  assert.equal(outcome.changes.length, 1);
});

test('the ending decides before the name: package.json, go.mod and yarn.lock', async () => {
  // package.json: the ending .json decides (the name only adds it to the catalogue).
  // go.mod: the ending .mod is not in the table, so the name decides; it is class (3).
  // yarn.lock: the ending .lock is not in the table, so the name decides.
  for (const name of ['package.json', 'go.mod', 'yarn.lock']) {
    const outcome = await compareFiles(
      { name, bytes: bytes('const alpha = 1;\n') },
      { name, bytes: bytes('const alpha = 2;\n') },
    );
    assert.equal(outcome.kind, 'result', name);
    if (outcome.kind !== 'result') continue;
    assert.equal(outcome.fileDetails.old.format, 'code', `${name}: read by the line reader`);
  }
});

test('the names ignore upper and lower case (the owner\'s decision of 2026-11-26, question 12.8)', async () => {
  for (const name of ['dockerfile', 'Dockerfile', 'DOCKERFILE', 'makefile', 'MAKEFILE', '.gitignore', '.GITIGNORE']) {
    const outcome = await compareFiles(
      { name, bytes: bytes('const alpha = 1;\n') },
      { name, bytes: bytes('const alpha = 2;\n') },
    );
    assert.equal(outcome.kind, 'result', name);
    if (outcome.kind !== 'result') continue;
    assert.equal(outcome.fileDetails.old.format, 'code', `${name}: read by the line reader`);
  }
});

test('the ending still decides first: Dockerfile.txt is a .txt file', async () => {
  const outcome = await compareFiles(
    { name: 'Dockerfile.txt', bytes: bytes('Alpha line one.\n') },
    { name: 'Dockerfile.txt', bytes: bytes('Alpha line two.\n') },
  );
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  assert.equal(outcome.fileDetails.old.format, 'txt');
  assert.equal(outcome.changes[0]?.label, 'Text changed');
});

test('the endings are matched in lower case, as they always were', () => {
  // .RST is .rst: the endings are in lower case (detect.ts's extensionOf).
  const entry = entryForFile('a.RST', extensionOf('a.RST'));
  assert.equal(entry?.label, 'rst');
  assert.equal(entry?.cls, 2);
});

test('a pair of two class (1) and class (2) files that use the same reader is compared', () => {
  // .txt and .rst are both read by the TXT reader.
  assert.deepEqual(two('a.txt', bytes('x'), 'b.rst', bytes('y')), {
    kind: 'accepted', old: 'txt', new: 'txt',
  });
  // .md and .markdown are both read by the Markdown reader.
  assert.deepEqual(two('a.md', bytes('# x'), 'b.markdown', bytes('# y')), {
    kind: 'accepted', old: 'md', new: 'md',
  });
});

test('a pair whose pairing rule gives the line reader is accepted and read by the line reader', async () => {
  // .md and .txt would use different readers, so both are read by the line reader
  // (the owner's answer of 2026-11-24, question 12.1).
  assert.deepEqual(two('a.md', bytes('# x'), 'b.txt', bytes('y')), {
    kind: 'accepted', old: 'code', new: 'code',
  });
  const outcome = await compareFiles({ name: 'a.md', bytes: bytes('# x') }, { name: 'b.txt', bytes: bytes('# y') });
  assert.equal(outcome.kind, 'result');
  if (outcome.kind !== 'result') return;
  assert.equal(outcome.fileDetails.old.format, 'code');
  assert.equal(outcome.fileDetails.new.format, 'code');
});

test('the mixed pairs are read by the reader the pairing rule gives (the plan\'s section 5)', async () => {
  const rows: readonly (readonly [string, string, string, string])[] = [
    // The two files, the reader of the pair, and the label its cards carry.
    ['a.md', 'b.txt', 'code', 'Line changed'],
    ['a.txt', 'b.py', 'code', 'Line changed'],
    ['a.json', 'b.txt', 'code', 'Line changed'],
    ['a.txt', 'b.rst', 'txt', 'Text changed'],
    ['a.md', 'b.markdown', 'md', 'Text changed'],
  ];
  for (const [oldName, newName, reader, label] of rows) {
    const outcome = await compareFiles(
      { name: oldName, bytes: bytes('const alpha = 1;\n') },
      { name: newName, bytes: bytes('const alpha = 2;\n') },
    );
    assert.equal(outcome.kind, 'result', `${oldName} and ${newName}`);
    if (outcome.kind !== 'result') continue;
    assert.equal(outcome.fileDetails.old.format, reader, `${oldName}: read by ${reader}`);
    assert.equal(outcome.fileDetails.new.format, reader, `${newName}: read by ${reader}`);
    assert.equal(outcome.changes.length, 1, `${oldName} and ${newName}: one card`);
    assert.equal(outcome.changes[0]?.label, label, `${oldName} and ${newName}: the card's label`);
  }
});

// ------------------------------------------------------------------ helpers

/** The front desk's answer for one file against a .txt file. */
function one(name: string, content: Uint8Array = bytes('hello\n')) {
  return checkFiles({ name, bytes: content }, { name: 'b.txt', bytes: bytes('b') });
}

/** The front desk's answer for two files. */
function two(oldName: string, oldBytes: Uint8Array, newName: string, newBytes: Uint8Array) {
  return checkFiles({ name: oldName, bytes: oldBytes }, { name: newName, bytes: newBytes });
}
