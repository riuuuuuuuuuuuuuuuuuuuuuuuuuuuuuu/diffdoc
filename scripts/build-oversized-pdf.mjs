// Builds new.pdf for the answer-key pair "unsafe-05-over-every-limit".
//
// The file is 53 MB (53,411,808 bytes) and has 412 pages, so it breaks the 50 MB file limit
// and the 300-page limit at once. It is too big to keep in the repo, so it is
// built here on demand and ignored by git. Output is deterministic.
//
//   node scripts/build-oversized-pdf.mjs

import { existsSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const OVERSIZED_PDF = join(root, 'answer-key/pairs/unsafe-05-over-every-limit/new.pdf');

const PAGES = 412;
const SIDE = 7300; // 7300 x 7300 greyscale image, stored uncompressed: 53,290,000 bytes
const MIN_BYTES = 50_000_000; // the 50 MB limit; MB is 1,000,000 bytes (SPEC section 7)
// expected.json expects "This file is 53 MB.", so the size must round to 53 MB.
const EXPECTED_MB = 53;

function build() {
  const objects = []; // objects[i] is object number i + 1
  const add = (body) => objects.push(body) && objects.length;

  const pixels = Buffer.alloc(SIDE * SIDE);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) pixels[y * SIDE + x] = (x ^ y) & 0xff;
  }

  add(null); // 1: catalog, filled in below
  add(null); // 2: page tree, filled in below
  const font = add(Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'));
  const image = add(Buffer.concat([
    Buffer.from(`<< /Type /XObject /Subtype /Image /Width ${SIDE} /Height ${SIDE} /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${pixels.length} >>\nstream\n`),
    pixels,
    Buffer.from('\nendstream'),
  ]));

  const kids = [];
  for (let n = 1; n <= PAGES; n++) {
    let content = `BT /F1 11 Tf 72 770 Td (Page ${n}) Tj ET`;
    if (n === 1) content += '\nq 451 0 0 451 72 300 cm /Im1 Do Q';
    const contents = add(Buffer.from(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    kids.push(add(Buffer.from(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >>`
      + ` /XObject << /Im1 ${image} 0 R >> >> /Contents ${contents} 0 R >>`,
    )));
  }
  objects[0] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>');
  objects[1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${PAGES} >>`);

  const parts = [Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let offset = parts[0].length;
  const offsets = [];
  objects.forEach((body, i) => {
    const chunk = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), body, Buffer.from('\nendobj\n')]);
    offsets.push(offset);
    offset += chunk.length;
    parts.push(chunk);
  });
  const xref = [`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`]
    .concat(offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)).join('');
  parts.push(Buffer.from(`${xref}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`));
  return Buffer.concat(parts);
}

/** Build the file unless it is already there. Returns its size in bytes. */
export function ensureOversizedPdf() {
  if (existsSync(OVERSIZED_PDF) && statSync(OVERSIZED_PDF).size > MIN_BYTES) {
    return statSync(OVERSIZED_PDF).size;
  }
  const pdf = build();
  if (Math.round(pdf.length / 1_000_000) !== EXPECTED_MB) {
    throw new Error(`oversized PDF is ${pdf.length} bytes, expected about ${EXPECTED_MB} MB`);
  }
  writeFileSync(OVERSIZED_PDF, pdf);
  return pdf.length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(`${OVERSIZED_PDF}: ${ensureOversizedPdf().toLocaleString('en')} bytes, ${PAGES} pages`);
}
