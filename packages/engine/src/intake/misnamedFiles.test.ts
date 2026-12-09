import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFiles, readFile } from './intake.ts';
import { matrixFiles, matrixSource } from './misnamedFiles.fixture.ts';

const unsupported = (extension: string) =>
  `DiffDoc doesn't support .${extension} files. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files.`;
const DAMAGED = "This file is damaged and couldn't be opened.";
const UNSUPPORTED_KIND = "DiffDoc doesn't support this kind of file. It compares PDF and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files.";
const CANNOT_PAIR = "These two files can't be compared with each other. Choose two PDF files, two Word files, two text or code files, two images, or two SVG files.";
const refusalIds = new Map<string, string>([
  [unsupported('rtf'), 'unsupported:rtf'],
  [unsupported('doc'), 'unsupported:doc'],
  [unsupported('odt'), 'unsupported:odt'],
  [unsupported('zip'), 'unsupported:zip'],
  [unsupported('xls'), 'unsupported:xls'],
  [DAMAGED, 'damaged'],
  [UNSUPPORTED_KIND, 'unsupported:kind'],
  [CANNOT_PAIR, 'cannotPair'],
]);

type Answer = Awaited<ReturnType<typeof readFile>> | ReturnType<typeof checkFiles>;

function idOf(result: Answer): string {
  if (result.kind === 'read') return `read:${result.file.name}:${result.file.bytes.length}`;
  if (result.kind === 'accepted') return `accepted:${result.old}:${result.new}`;
  const message = refusalIds.get(result.message) ?? `unexpected:${JSON.stringify(result.message)}`;
  return `refused:${result.file}:${message}`;
}

const NAMES = [
  'rtf-no-nul.rtf', 'rtf-no-nul.txt', 'rtf-no-nul.md', 'rtf-no-nul.py',
  'rtf-no-nul.json', 'rtf-no-nul.docx', 'rtf-no-nul.doc', 'rtf-no-nul',
  'rtf-bin.rtf', 'rtf-bin.txt', 'rtf-bin.md', 'rtf-bin.py',
  'rtf-bin.json', 'rtf-bin.docx', 'rtf-bin.doc', 'rtf-bin',
  'odt.odt', 'odt.docx', 'odt.zip', 'odt.txt',
  'doc.doc', 'doc.docx', 'doc.xls', 'doc.txt',
  'doc', 'hybrid.docx', 'hybrid.odt', 'no-word-document.doc',
  'no-word-document.docx',
] as const;

const EXPECTED_READS = [
  'refused:old:unsupported:rtf', 'read:rtf-no-nul.txt:55', 'read:rtf-no-nul.md:55', 'read:rtf-no-nul.py:55',
  'read:rtf-no-nul.json:55', 'refused:old:damaged', 'refused:old:unsupported:doc', 'refused:old:unsupported:kind',
  'refused:old:unsupported:rtf', 'refused:old:damaged', 'refused:old:damaged', 'refused:old:damaged',
  'refused:old:damaged', 'refused:old:damaged', 'refused:old:unsupported:doc', 'refused:old:unsupported:kind',
  'refused:old:unsupported:odt', 'refused:old:damaged', 'refused:old:unsupported:zip', 'refused:old:damaged',
  'refused:old:unsupported:doc', 'refused:old:damaged', 'refused:old:unsupported:xls', 'refused:old:damaged',
  'refused:old:unsupported:kind', 'read:hybrid.docx:389', 'read:hybrid.odt:389', 'refused:old:unsupported:doc',
  'refused:old:damaged',
] as const;

const EXPECTED_PAIRS = [
  [['refused:old:unsupported:rtf', 29]],
  [['refused:new:unsupported:rtf', 1], ['accepted:txt:txt', 1], ['accepted:code:code', 3], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:rtf', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:odt', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:cannotPair', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:new:unsupported:rtf', 1], ['accepted:code:code', 1], ['accepted:md:md', 1], ['accepted:code:code', 2], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:rtf', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:odt', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:cannotPair', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:new:unsupported:rtf', 1], ['accepted:code:code', 4], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:rtf', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:odt', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:cannotPair', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:new:unsupported:rtf', 1], ['accepted:code:code', 4], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:rtf', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:odt', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:cannotPair', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:doc', 29]],
  [['refused:old:unsupported:kind', 29]],
  [['refused:old:unsupported:rtf', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:doc', 29]],
  [['refused:old:unsupported:kind', 29]],
  [['refused:old:unsupported:odt', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:zip', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:doc', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:xls', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:kind', 29]],
  [['refused:new:unsupported:rtf', 1], ['refused:both:cannotPair', 4], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:rtf', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:odt', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['accepted:docx:docx', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:new:unsupported:rtf', 1], ['refused:old:cannotPair', 4], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:rtf', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsupported:odt', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['accepted:docx:docx', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:old:unsupported:doc', 29]],
  [['refused:old:damaged', 29]],
] as const;

const expectedPairs = EXPECTED_PAIRS.map((row) =>
  row.flatMap(([answer, count]) => Array.from({ length: count }, () => answer)));

test('every file and ordered pair of the round-2 matrix answers exactly as master 85d13d5', async () => {
  assert.deepEqual(matrixFiles.map((file) => file.name), [...NAMES]);
  assert.equal(EXPECTED_READS.length, matrixFiles.length);
  assert.equal(expectedPairs.length, matrixFiles.length);

  for (let index = 0; index < matrixFiles.length; index++) {
    const file = matrixFiles[index]!;
    assert.equal(idOf(await readFile(matrixSource(file), 'old')), EXPECTED_READS[index], `read ${file.name}`);
  }
  for (let index = 0; index < matrixFiles.length; index++) {
    const file = matrixFiles[index]!;
    const input = { name: file.name, bytes: file.content };
    assert.equal(idOf(checkFiles(input, input)), expectedPairs[index]![index], `check ${file.name} with itself`);
  }
  for (let oldIndex = 0; oldIndex < matrixFiles.length; oldIndex++) {
    const expected = expectedPairs[oldIndex]!;
    assert.equal(expected.length, matrixFiles.length);
    for (let newIndex = 0; newIndex < matrixFiles.length; newIndex++) {
      const oldFile = matrixFiles[oldIndex]!;
      const newFile = matrixFiles[newIndex]!;
      const actual = idOf(checkFiles(
        { name: oldFile.name, bytes: oldFile.content },
        { name: newFile.name, bytes: newFile.content },
      ));
      assert.equal(actual, expected[newIndex], `pair ${oldFile.name} -> ${newFile.name}`);
    }
  }
});
