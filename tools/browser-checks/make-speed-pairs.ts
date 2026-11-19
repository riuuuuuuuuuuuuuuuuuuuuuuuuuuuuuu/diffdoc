// Builds the pairs the speed measure of Stage 10 Part D uses: two long documents, one Word and
// one PDF, too big to keep in the repository.
//
// - speed-300-pages-word: the pair of Stage 8 Part C3's measurement (docs/ROADMAP.md Stage 10 names
//   "a 300-page Word file, 10.8 MB of XML, 15,301 blocks including one 5,000-row table, against a
//   copy with one paragraph and one cell edited"): 15,300 paragraphs of 30 words, one 5,000-row
//   three-cell table, <Pages>300</Pages>, one paragraph and one cell edited.
// - speed-300-pages-pdf: 300 pages of 40 lines (the recipe of make-pdfs.ts's pdf-large-cancel), with
//   one line of page 150 edited.
//
// Usage: node tools/browser-checks/make-speed-pairs.ts [out dir]   (default tools/browser-checks/pairs)
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { buildPdf } from '../../packages/engine/src/readers/pdf/fixture.ts';
import { buildDocx } from '../../packages/engine/src/readers/docx/fixture.ts';

const root = process.argv[2] ?? fileURLToPath(new URL('pairs', import.meta.url));
const put = (name: string, ext: string, old: Uint8Array, neu: Uint8Array) => {
  mkdirSync(`${root}/${name}`, { recursive: true });
  writeFileSync(`${root}/${name}/old.${ext}`, old);
  writeFileSync(`${root}/${name}/new.${ext}`, neu);
};

// Seeded, so every run builds the same bytes. The words are made once and both files use them,
// so the two differ only where the edits are.
let seed = 3;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const word = () => Array.from({ length: 2 + Math.floor(rnd() * 7) }, () => String.fromCharCode(97 + Math.floor(rnd() * 26))).join('');

/** The paragraphs of the Word pair: the same text in both files. */
const PARAGRAPH_TEXT = Array.from({ length: 15300 }, () => Array.from({ length: 30 }, word).join(' '));
/** The rows of the Word pair's table: the same cells in both files. */
const ROW_TEXT = Array.from({ length: 5000 }, () => Array.from({ length: 3 }, word));

// ---- the Word pair
const PARAGRAPHS = 15300;
const TABLE_ROWS = 5000;
const paragraph = (text: string) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
const cell = (text: string) => `<w:tc><w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p></w:tc>`;
const row = (a: string, b: string, c: string) => `<w:tr>${cell(a)}${cell(b)}${cell(c)}</w:tr>`;
const table = (rows: readonly string[][]) => `<w:tbl>${rows.map((r) => row(...r)).join('')}</w:tbl>`;

const wordFile = (edit: boolean) => {
  const paragraphs = PARAGRAPH_TEXT.map((text, k) => paragraph(edit && k === 7000 ? `${text} changed` : text));
  const rows = ROW_TEXT.map((cells, k) => (edit && k === 2500 ? [cells[0]!, `${cells[1]!}x`, cells[2]!] : cells));
  return buildDocx({
    body: paragraphs.join('') + table(rows),
    app: `<Pages>300</Pages>`,
  });
};
put('speed-300-pages-word', 'docx', wordFile(false), wordFile(true));

// ---- the PDF pair: 300 pages of 40 lines, one line of page 150 edited
const PDF_TEXT = Array.from({ length: 300 * 40 }, () => Array.from({ length: 11 }, word).join(' '));
const pdfFile = (edit: boolean) => buildPdf({
  pages: Array.from({ length: 300 }, (_, page) => ({
    texts: Array.from({ length: 40 }, (_, k) => {
      const at = page * 40 + k;
      return { text: edit && page === 149 && k === 20 ? `${PDF_TEXT[at]} changed` : PDF_TEXT[at], x: 72, y: 760 - 18 * k };
    }),
  })),
});
put('speed-300-pages-pdf', 'pdf', pdfFile(false), pdfFile(true));

console.log(`built speed-300-pages-word and speed-300-pages-pdf in ${root}`);

// ---- the Word pair without the table: the same paragraphs, so the view's cost can be told from
// the table's (the speed measure's own experiment).
const wordNoTable = (edit: boolean) => buildDocx({
  body: PARAGRAPH_TEXT.map((text, k) => paragraph(edit && k === 7000 ? `${text} changed` : text)).join(''),
  app: `<Pages>300</Pages>`,
});
put('speed-300-pages-word-no-table', 'docx', wordNoTable(false), wordNoTable(true));

// ---- a tenth of the Word pair: the same text, so the cost of the rows can be told from the
// cost of the comparison.
const tenth = (edit: boolean) => buildDocx({
  body: PARAGRAPH_TEXT.slice(0, 1530).map((text, k) => paragraph(edit && k === 700 ? `${text} changed` : text)).join(''),
  app: `<Pages>30</Pages>`,
});
put('speed-30-pages-word', 'docx', tenth(false), tenth(true));

// ---- the picture pair of Stage 5 Part E's speed measurement: a 12 megapixel pair (4000 x 3000
// JPEGs) of a real photograph, with one 600 x 400 patch brightened by 45 levels in the new file.
// The same photograph is used, so the alignment, the difference map and the grouping are measured
// on the picture a user would compare and not on flat colours.
const PHOTO = fileURLToPath(new URL('../../tools/answer-key/real/img-real-01/photo.jpg', import.meta.url));
const PATCH = { left: 1000, top: 1200, width: 600, height: 400 };
const { data, info } = await sharp(PHOTO).resize(4000, 3000, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const neu = Buffer.from(data);
for (let y = PATCH.top; y < PATCH.top + PATCH.height; y++) {
  for (let x = PATCH.left; x < PATCH.left + PATCH.width; x++) {
    const at = (y * info.width + x) * info.channels;
    for (let c = 0; c < 3; c++) neu[at + c] = Math.min(255, neu[at + c]! + 45);
  }
}
const jpeg = (pixels) => sharp(pixels, { raw: info }).jpeg({ quality: 90 }).toBuffer();
put('speed-12-mp-picture', 'jpg', new Uint8Array(await jpeg(Buffer.from(data))), new Uint8Array(await jpeg(neu)));
