// Builds the PDF pairs the browser checks use that are too big, or too odd,
// to keep in the repo: a locked file, a 301-page file, a page with no text,
// and a 300-page file big enough to click Cancel while it is read.
// Usage: node tools/browser-checks/make-pdfs.ts [out dir]   (default tools/browser-checks/pairs)

import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildPdf } from '../../packages/engine/src/readers/pdf/fixture.ts';

const root = process.argv[2] ?? fileURLToPath(new URL('pairs', import.meta.url));
const put = (name: string, old: Uint8Array, neu: Uint8Array) => {
  mkdirSync(`${root}/${name}`, { recursive: true });
  writeFileSync(`${root}/${name}/old.pdf`, old);
  writeFileSync(`${root}/${name}/new.pdf`, neu);
};
const page = (lines: string[]) => ({ texts: lines.map((t, k) => ({ text: t, x: 72, y: 742 - 30 * k })) });
const normal = buildPdf({ pages: [page(['A normal first page.']), page(['A normal second page.'])] });
const hex = (n: number, seed: number) => Array.from({ length: n }, (_, k) => ((k * 37 + seed) & 0xff).toString(16).padStart(2, '0')).join('');

put('pdf-password', normal, buildPdf({
  pages: [page(['Locked.'])],
  objects: [`<< /Filter /Standard /V 2 /R 3 /Length 128 /P -3904 /O <${hex(32, 11)}> /U <${hex(32, 29)}> >>`],
  trailerExtra: `/Encrypt 7 0 R /ID [<${hex(16, 3)}> <${hex(16, 3)}>]`,
}));
put('pdf-301-pages', normal, buildPdf({ pages: Array.from({ length: 301 }, (_, k) => page([`This is page ${k + 1} of the long report.`])) }));
put('pdf-no-text-page', buildPdf({ pages: [page(['The bridge is safe.']), { texts: [] }] }), buildPdf({ pages: [page(['The bridge is sound.']), { texts: [] }] }));

// Seeded, so every run builds the same bytes.
let seed = 3;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const word = () => Array.from({ length: 2 + Math.floor(rnd() * 7) }, () => String.fromCharCode(97 + Math.floor(rnd() * 26))).join('');
const big = buildPdf({ pages: Array.from({ length: 300 }, () => ({ texts: Array.from({ length: 40 }, (_, k) => ({ text: Array.from({ length: 11 }, word).join(' '), x: 72, y: 760 - 18 * k })) })) });
put('pdf-large-cancel', big, big.slice());

console.log(`Written to ${root}`);
