// Builds the worst-case pairs the export measures use (Stage 9, plan decision 10), too big to keep
// in the repo:
// - export-300-pages-text: two 300-page PDFs, one word changed on every page (300 Text changed cards);
// - export-300-pages-size: the same 300 pages, A4 against US Letter (300 Page layout changed cards,
//   each a page the page views draw);
// - export-200-areas: two 2000 x 1000 PNGs with 200 squares that changed colour (200 Area changed cards);
// - export-50-megapixels: two 8000 x 6250 PNGs (50 megapixels) with three squares changed;
// - export-real-photo-png and export-real-photo-webp: the answer key's own real photograph (a
//   market stall with three edits) as a PNG and as a lossless WEBP, so the PNG and the WEBP are
//   walked on a real photograph and not on drawn shapes only (Stage 9 Part F). The pixels are the
//   photograph's own: the answer key's real photos are JPEGs, and no pair is added to the answer key;
// - export-big-code: two JavaScript files of 3,099 and 3,101 lines with seven changes between them
//   (Stage 12 Part K). A result of more than 3,000 lines is drawn as a window on the screen (the
//   owner's answer of 2026-12-02, 12.37), and the exports must hold every change and every line
//   all the same. The pair is made here, on demand, and never kept in the repository.
//
// Usage: node tools/browser-checks/make-export-pairs.ts [out dir]   (default tools/browser-checks/pairs)
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encode } from 'fast-png';
import sharp from 'sharp';
import { buildPdf } from '../../packages/engine/src/readers/pdf/fixture.ts';

const root = process.argv[2] ?? fileURLToPath(new URL('pairs', import.meta.url));
const put = (name: string, ext: string, old: Uint8Array, neu: Uint8Array) => {
  mkdirSync(`${root}/${name}`, { recursive: true });
  writeFileSync(`${root}/${name}/old.${ext}`, old);
  writeFileSync(`${root}/${name}/new.${ext}`, neu);
};

// Seeded, so every run builds the same bytes.
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const word = () => Array.from({ length: 3 + Math.floor(rnd() * 6) }, () => String.fromCharCode(97 + Math.floor(rnd() * 26))).join('');
// Paragraphs of two lines: 18 pt between the lines of a paragraph, 30 pt between paragraphs (the reader's
// paragraph rule needs the gap to be wider than the usual step).
const lines = Array.from({ length: 300 }, () => Array.from({ length: 18 }, () => `${Array.from({ length: 10 }, word).join(' ')}.`));
const pages = (edit: boolean, size: { width: number; height: number }) => lines.map((page, p) => ({
  ...size,
  texts: page.map((line, k) => ({ text: edit && k === 5 ? `${line.slice(0, -1)} changed${p}.` : line, x: 72, y: size.height - 80 - 18 * k - 12 * Math.floor(k / 2) })),
}));
const A4 = { width: 595, height: 842 }, LETTER = { width: 612, height: 792 };
put('export-300-pages-text', 'pdf', buildPdf({ pages: pages(false, A4) }), buildPdf({ pages: pages(true, A4) }));
put('export-300-pages-size', 'pdf', buildPdf({ pages: pages(false, A4) }), buildPdf({ pages: pages(false, LETTER) }));

/** A white picture with squares of a colour at the given places. */
function picture(width: number, height: number, squares: readonly { x: number; y: number; size: number; rgb: readonly [number, number, number] }[]): Uint8Array {
  const data = new Uint8Array(width * height * 4).fill(255);
  for (const s of squares) {
    for (let y = s.y; y < s.y + s.size; y++) {
      for (let x = s.x; x < s.x + s.size; x++) {
        const at = (y * width + x) * 4;
        data[at] = s.rgb[0]; data[at + 1] = s.rgb[1]; data[at + 2] = s.rgb[2];
      }
    }
  }
  return encode({ width, height, data, channels: 4 });
}
const grid = Array.from({ length: 200 }, (_, k) => ({ x: 35 + (k % 20) * 100, y: 35 + Math.floor(k / 20) * 100, size: 30 }));
put('export-200-areas', 'png',
  picture(2000, 1000, grid.map((s) => ({ ...s, rgb: [200, 40, 40] as const }))),
  picture(2000, 1000, grid.map((s) => ({ ...s, rgb: [40, 40, 200] as const }))));
const big = [{ x: 500, y: 500, size: 400 }, { x: 4000, y: 3000, size: 300 }, { x: 7000, y: 5500, size: 500 }];
put('export-50-megapixels', 'png',
  picture(8000, 6250, big.map((s) => ({ ...s, rgb: [200, 40, 40] as const }))),
  picture(8000, 6250, big.map((s) => ({ ...s, rgb: [40, 40, 200] as const }))));

// The answer key's own real photograph, as a PNG and as a lossless WEBP (Stage 9 Part F).
const market = fileURLToPath(new URL('../../answer-key/pairs/img-34-real-market/', import.meta.url));
const photograph = async (name: string, ext: 'png' | 'webp') => {
  mkdirSync(`${root}/${name}`, { recursive: true });
  for (const side of ['old', 'new'] as const) {
    const bytes = await sharp(`${market}${side}.jpg`)
      .toFormat(ext, ext === 'webp' ? { lossless: true } : {})
      .toBuffer();
    writeFileSync(`${root}/${name}/${side}.${ext}`, bytes);
  }
};
await photograph('export-real-photo-png', 'png');
await photograph('export-real-photo-webp', 'webp');

// A code result over the window's size (Stage 12 Part K): 3,099 lines in the old file and 3,101 in
// the new one, with five lines changed, one line added and one line removed. The lines are short,
// so the file is small (about 70 KB) and the syntax colours are drawn (both files are under
// 100 KB, the owner's answer of 2026-11-27, 12.15): the heaviest case of the window.
const oldLines: string[] = [];
const newLines: string[] = [];
for (let k = 1; k <= 3100; k++) {
  oldLines.push(`const value${k} = ${k};`);
  newLines.push(`const value${k} = ${k};`);
}
for (const k of [10, 500, 1500, 2500, 3000]) newLines[k - 1] = `const value${k} = ${k + 1};`;
newLines.splice(100, 0, 'const inserted = true;');
oldLines.splice(2000, 1);
mkdirSync(`${root}/export-big-code`, { recursive: true });
writeFileSync(`${root}/export-big-code/old.js`, `${oldLines.join('\n')}\n`);
writeFileSync(`${root}/export-big-code/new.js`, `${newLines.join('\n')}\n`);

console.log(`Written to ${root}`);