// The name the site shows for a file (Stage 12 Part H, the owner's answer of 2026-11-30,
// 12.24: option A, the file's own name from the catalogue's display names).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CODE_FORMATS, FORMAT_OF_READER, entryForFile } from './codeFormats.ts';
import { extensionOf } from './detect.ts';
import { displayNameOf } from './displayName.ts';
import { compareFiles } from '../compare.ts';
import { fileDetailRows } from '../view/details.ts';

const bytes = (s: string) => new TextEncoder().encode(s);

/**
 * The entries an ending shadows: the file shows the ending's name, because the ending decides
 * first (the front desk's own rule; the review-shots/s12-c.md report, section 11.3, names the
 * thirteen). Every one of the other 143 entries shows its own display name.
 */
const SHADOWED: Readonly<Record<string, string>> = {
  'CLAUDE.md': 'MD',
  'AGENTS.md': 'MD',
  'GEMINI.md': 'MD',
  'README.md': 'MD',
  'CONTRIBUTING.md': 'MD',
  '*.prompt.md': 'MD',
  '*.instructions.md': 'MD',
  'CMakeLists.txt': 'TXT',
  'package.json': 'JSON',
  'pyproject.toml': 'TOML',
  'Cargo.toml': 'TOML',
  'package-lock.json': 'JSON',
  'pnpm-lock.yaml': 'YAML',
};

test('a file of the Text & Code family shows its own name', () => {
  assert.equal(displayNameOf('old.py', 'code'), 'Python');
  assert.equal(displayNameOf('old.js', 'code'), 'JavaScript');
  assert.equal(displayNameOf('Dockerfile', 'code'), 'Dockerfile');
  assert.equal(displayNameOf('dockerfile', 'code'), 'Dockerfile');
  assert.equal(displayNameOf('old.text', 'txt'), 'TXT');
  assert.equal(displayNameOf('old.markdown', 'md'), 'MD');
  assert.equal(displayNameOf('old.yml', 'code'), 'YAML');
  assert.equal(displayNameOf('old.htm', 'code'), 'HTML');
  assert.equal(displayNameOf('old.txt', 'txt'), 'TXT');
  assert.equal(displayNameOf('old.md', 'md'), 'MD');
  assert.equal(displayNameOf('old.rst', 'txt'), 'reStructuredText');
});

test('every other format shows what it shows today', () => {
  assert.equal(displayNameOf('old.pdf', 'pdf'), 'PDF');
  assert.equal(displayNameOf('old.docx', 'docx'), 'DOCX');
  assert.equal(displayNameOf('old.png', 'png'), 'PNG');
  assert.equal(displayNameOf('old.jpg', 'jpg'), 'JPG');
  assert.equal(displayNameOf('old.webp', 'webp'), 'WEBP');
  assert.equal(displayNameOf('old.svg', 'svg'), 'SVG');
  // A file whose bytes are another format is not of the family: it shows what its bytes are.
  assert.equal(displayNameOf('old.txt', 'pdf'), 'PDF');
  assert.equal(displayNameOf('old.py', 'png'), 'PNG');
});

test('a mixed pair shows each file\'s own name, though both are read by the line reader', async () => {
  const out = await compareFiles(
    { name: 'old.txt', bytes: bytes('alpha\nbeta\n') },
    { name: 'new.py', bytes: bytes('alpha\ngamma\n') },
    {},
  );
  if (out.kind !== 'result') throw new Error(`expected a result, got a refusal: ${out.message}`);
  // Both files are read by the line reader, so the engine reports the family for both.
  assert.equal(out.fileDetails.old.format, 'code');
  assert.equal(out.fileDetails.new.format, 'code');
  const format = fileDetailRows(out.fileDetails.old, out.fileDetails.new).find((row) => row.label === 'Format')!;
  assert.equal(format.old, 'TXT');
  assert.equal(format.new, 'Python');
});

test('a pasted pair shows TXT', async () => {
  const out = await compareFiles(
    { name: 'Pasted old text.txt', bytes: bytes('alpha\nbeta\n') },
    { name: 'Pasted new text.txt', bytes: bytes('alpha\ngamma\n') },
    {},
  );
  if (out.kind !== 'result') throw new Error(`expected a result, got a refusal: ${out.message}`);
  const format = fileDetailRows(out.fileDetails.old, out.fileDetails.new).find((row) => row.label === 'Format')!;
  assert.equal(format.old, 'TXT');
  assert.equal(format.new, 'TXT');
});

test('every one of the 156 entries gives its own display name', () => {
  assert.equal(CODE_FORMATS.length, 156);
  for (const entry of CODE_FORMATS) {
    // The file the entry describes: an ending, a whole name, or a name with the suffix.
    const name = entry.key === 'ending' ? `file.${entry.ending}`
      : entry.key === 'name' ? entry.name
      : `file${entry.suffix}`;
    const format = FORMAT_OF_READER[entry.reader];
    // The name the front desk's own lookup reaches for that file.
    const reached = entryForFile(name, extensionOf(name));
    const want = reached ? reached.displayName : format.toUpperCase();
    assert.equal(displayNameOf(name, format), want, entry.label);
    // Every entry but the thirteen an ending shadows gives its OWN name.
    if (entry.key !== 'suffix' && !(entry.label in SHADOWED)) {
      assert.equal(want, entry.displayName, entry.label);
    }
  }
  // The thirteen an ending shadows, each with the name its file shows.
  for (const [label, shown] of Object.entries(SHADOWED)) {
    const entry = CODE_FORMATS.find((e) => e.label === label)!;
    const name = entry.key === 'ending' ? `file.${entry.ending}` : entry.key === 'name' ? entry.name : `file${entry.suffix}`;
    assert.equal(displayNameOf(name, FORMAT_OF_READER[entry.reader]), shown, label);
  }
  assert.equal(Object.keys(SHADOWED).length, 13);
});
