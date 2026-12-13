// The round-2 misnamed matrix (Stage 13 Part B, 2026-12-09): every file and every ordered pair of
// the 29 files answers exactly as master 85d13d5 answered, with the two changes the owner made on
// 2026-12-12 when the three readers were turned on (Stage 13 Part F):
// - the four own-ending controls (`rtf-no-nul.rtf`, `rtf-bin.rtf`, `odt.odt`, `doc.doc`) are read
//   now, because ODT, RTF and DOC are formats DiffDoc compares (Part F, item 1); they are not
//   misnamed cases (docs/STAGE13_PLAN.md section 9);
// - the hybrid zip is refused as unsafe under every name and ending (the owner's answer 13.25).
// The 25 misnamed answers are unchanged: `rtf-no-nul.doc`, `rtf-bin.doc` and
// `no-word-document.doc` keep "DiffDoc doesn't support .doc files." (13.24, the ending decides).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFiles, readFile } from './intake.ts';
import { matrixFiles, matrixSource } from './misnamedFiles.fixture.ts';

const COMPARES = 'It compares PDF, Word (DOCX and DOC), ODT and RTF files, text and code files, images (PNG, JPG, WEBP) and SVG files.';
const unsupported = (extension: string) => `DiffDoc doesn't support .${extension} files. ${COMPARES}`;
const DAMAGED = "This file is damaged and couldn't be opened.";
const UNSUPPORTED_KIND = `DiffDoc doesn't support this kind of file. ${COMPARES}`;
const CANNOT_PAIR = "These two files can't be compared with each other. Choose two files of the same kind: two PDF, DOCX, DOC, ODT or RTF files, two text or code files, two images, or two SVG files.";
const UNSAFE = "This file couldn't be opened safely, so DiffDoc stopped.";
const refusalIds = new Map<string, string>([
  [unsupported('rtf'), 'unsupported:rtf'],
  [unsupported('doc'), 'unsupported:doc'],
  [unsupported('odt'), 'unsupported:odt'],
  [unsupported('zip'), 'unsupported:zip'],
  [unsupported('xls'), 'unsupported:xls'],
  [DAMAGED, 'damaged'],
  [UNSUPPORTED_KIND, 'unsupported:kind'],
  [CANNOT_PAIR, 'cannotPair'],
  [UNSAFE, 'unsafe'],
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
  'read:rtf-no-nul.rtf:55', 'read:rtf-no-nul.txt:55', 'read:rtf-no-nul.md:55', 'read:rtf-no-nul.py:55',
  'read:rtf-no-nul.json:55', 'refused:old:damaged', 'refused:old:unsupported:doc', 'refused:old:unsupported:kind',
  'read:rtf-bin.rtf:48', 'refused:old:damaged', 'refused:old:damaged', 'refused:old:damaged',
  'refused:old:damaged', 'refused:old:damaged', 'refused:old:unsupported:doc', 'refused:old:unsupported:kind',
  'read:odt.odt:750', 'refused:old:damaged', 'refused:old:unsupported:zip', 'refused:old:damaged',
  'read:doc.doc:17920', 'refused:old:damaged', 'refused:old:unsupported:xls', 'refused:old:damaged',
  'refused:old:unsupported:kind', 'refused:old:unsafe', 'refused:old:unsafe', 'refused:old:unsupported:doc',
  'refused:old:damaged',
] as const;

const EXPECTED_PAIRS = [
  [['accepted:rtf:rtf', 1], ['refused:both:cannotPair', 4], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['accepted:rtf:rtf', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsafe', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:both:cannotPair', 1], ['accepted:txt:txt', 1], ['accepted:code:code', 3], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsafe', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:both:cannotPair', 1], ['accepted:code:code', 1], ['accepted:md:md', 1], ['accepted:code:code', 2], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsafe', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:both:cannotPair', 1], ['accepted:code:code', 4], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsafe', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:both:cannotPair', 1], ['accepted:code:code', 4], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsafe', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:doc', 29]],
  [['refused:old:unsupported:kind', 29]],
  [['accepted:rtf:rtf', 1], ['refused:both:cannotPair', 4], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['accepted:rtf:rtf', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsafe', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:old:damaged', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:doc', 29]],
  [['refused:old:unsupported:kind', 29]],
  [['refused:both:cannotPair', 5], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['accepted:odt:odt', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsafe', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:zip', 29]],
  [['refused:old:damaged', 29]],
  [['refused:both:cannotPair', 5], ['refused:new:damaged', 1], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 5], ['refused:new:unsupported:doc', 1], ['refused:new:unsupported:kind', 1], ['refused:both:cannotPair', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:zip', 1], ['refused:new:damaged', 1], ['accepted:doc:doc', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:xls', 1], ['refused:new:damaged', 1], ['refused:new:unsupported:kind', 1], ['refused:new:unsafe', 2], ['refused:new:unsupported:doc', 1], ['refused:new:damaged', 1]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:xls', 29]],
  [['refused:old:damaged', 29]],
  [['refused:old:unsupported:kind', 29]],
  [['refused:old:unsafe', 29]],
  [['refused:old:unsafe', 29]],
  [['refused:old:unsupported:doc', 29]],
  [['refused:old:damaged', 29]]
] as const;

const expectedPairs = EXPECTED_PAIRS.map((row) =>
  row.flatMap(([answer, count]) => Array.from({ length: count }, () => answer)));

test('every file and ordered pair of the round-2 matrix answers as the owner decided on 2026-12-12 (13.24 and 13.25)', async () => {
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
