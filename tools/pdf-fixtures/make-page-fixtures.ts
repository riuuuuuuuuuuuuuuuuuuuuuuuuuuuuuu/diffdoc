// Builds the tiny synthetic PDFs the page-reading tests use (Stage 6 Part C1):
// flat shapes, a few words and a grey or colour test pattern, each well under
// 50 KB. The same bytes every run (no dates, no random data).
// Usage: node tools/pdf-fixtures/make-page-fixtures.ts [out dir]
//   (default packages/engine/src/readers/pdf/page-fixtures)

import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const out = process.argv[2] ?? fileURLToPath(new URL('../../packages/engine/src/readers/pdf/page-fixtures/', import.meta.url));

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
const join = (parts: readonly Uint8Array[]) => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
};

/** A PDF written object by object. Object 1 is the catalog, 2 the page tree, 3 Helvetica. */
class Pdf {
  private readonly objects: Uint8Array[] = [latin1(''), latin1(''), latin1('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')];
  private readonly pages: number[] = [];

  add(body: string | Uint8Array): number {
    this.objects.push(typeof body === 'string' ? latin1(body) : body);
    return this.objects.length;
  }

  stream(dict: string, data: Uint8Array): number {
    return this.add(join([latin1(`<< ${dict} /Length ${data.length} >>\nstream\n`), data, latin1('\nendstream')]));
  }

  page(content: string | Uint8Array, xobjects: Readonly<Record<string, number>> = {}, size: readonly [number, number] = [612, 792]): void {
    const contents = this.stream('', typeof content === 'string' ? latin1(content) : content);
    const xo = Object.entries(xobjects).map(([name, n]) => `/${name} ${n} 0 R`).join(' ');
    this.pages.push(this.add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size[0]} ${size[1]}] /Resources << /Font << /F1 3 0 R >> /XObject << ${xo} >> >> /Contents ${contents} 0 R >>`));
  }

  bytes(): Uint8Array {
    this.objects[0] = latin1('<< /Type /Catalog /Pages 2 0 R >>');
    this.objects[1] = latin1(`<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((p) => `${p} 0 R`).join(' ')}] >>`);
    const parts: Uint8Array[] = [latin1('%PDF-1.7\n')];
    const offsets: number[] = [];
    let at = parts[0]!.length;
    this.objects.forEach((body, k) => {
      offsets.push(at);
      const part = join([latin1(`${k + 1} 0 obj\n`), body, latin1('\nendobj\n')]);
      parts.push(part);
      at += part.length;
    });
    const xref = [`xref\n0 ${this.objects.length + 1}\n0000000000 65535 f \n`, ...offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`)].join('');
    parts.push(latin1(`${xref}trailer\n<< /Size ${this.objects.length + 1} /Root 1 0 R >>\nstartxref\n${at}\n%%EOF\n`));
    return join(parts);
  }
}

/** A grey test pattern: a diagonal gradient with a black square at (sx, sy). */
function greyPattern(w: number, h: number, sx: number, sy: number, side: number): Uint8Array {
  const px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const inSquare = x >= sx && x < sx + side && y >= sy && y < sy + side;
    px[y * w + x] = inSquare ? 0 : Math.round((255 * (x + y)) / (w + h - 2));
  }
  return px;
}

/** A colour test pattern: three flat bands (red, green, blue) over a grey gradient. */
function colourPattern(w: number, h: number): Uint8Array {
  const px = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3;
    const band = Math.floor((3 * y) / h);
    const g = Math.round((255 * x) / (w - 1));
    px[i] = band === 0 ? 220 : g >> 1;
    px[i + 1] = band === 1 ? 200 : g >> 1;
    px[i + 2] = band === 2 ? 210 : g >> 1;
  }
  return px;
}

const flateGrey = (pdf: Pdf, w: number, h: number, px: Uint8Array) =>
  pdf.stream(`/Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode`, deflateSync(px, { level: 9 }));

const text = (lines: readonly string[], x = 72, top = 720) =>
  lines.map((line, k) => `BT /F1 14 Tf ${x} ${top - 22 * k} Td (${line}) Tj ET`).join('\n');

const files: Record<string, Uint8Array> = {};

// One Flate grey image with a few words; and the same with the square moved (a changed image).
for (const [name, sx] of [['one-image', 8], ['one-image-changed', 30]] as const) {
  const pdf = new Pdf();
  const im = flateGrey(pdf, 64, 48, greyPattern(64, 48, sx, 12, 16));
  pdf.page(`${text(['A page with one picture.'])}\nq 256 0 0 192 72 400 cm /Im0 Do Q`, { Im0: im });
  files[name] = pdf.bytes();
}

// One image XObject drawn on three pages (pdf.js shares it across pages from the second page on).
{
  const pdf = new Pdf();
  const im = flateGrey(pdf, 64, 48, greyPattern(64, 48, 8, 12, 16));
  for (let n = 1; n <= 3; n++) pdf.page(`${text([`Shared picture, page ${n}.`])}\nq 256 0 0 192 ${72 + 20 * n} 400 cm /Im0 Do Q`, { Im0: im });
  files['shared-image'] = pdf.bytes();
}

// An inline image (BI ... ID ... EI), its data in ASCII hex so no byte can look like "EI".
{
  const pdf = new Pdf();
  const hex = Array.from(greyPattern(16, 16, 4, 4, 6), (v) => v.toString(16).padStart(2, '0')).join('');
  pdf.page(`${text(['An inline picture.'])}\nq 128 0 0 128 72 400 cm BI /W 16 /H 16 /CS /G /BPC 8 /F /AHx ID\n${hex}>\nEI Q`);
  files['inline-image'] = pdf.bytes();
}

// A 1-bit image mask filled black: stripes 8 rows tall.
{
  const pdf = new Pdf();
  const bits = Uint8Array.from({ length: 64 * 8 }, (_, k) => (Math.floor(k / 64) % 2 ? 0x0f : 0xf0));
  const mask = pdf.stream('/Type /XObject /Subtype /Image /Width 64 /Height 64 /ImageMask true', bits);
  pdf.page(`${text(['A picture mask.'])}\nq 0 g 128 0 0 128 72 400 cm /Mk0 Do Q`, { Mk0: mask });
  files['image-mask'] = pdf.bytes();
}

// Two different images on one page.
{
  const pdf = new Pdf();
  const a = flateGrey(pdf, 64, 48, greyPattern(64, 48, 8, 12, 16));
  const b = flateGrey(pdf, 32, 32, greyPattern(32, 32, 20, 2, 8));
  pdf.page(`${text(['Two pictures.'])}\nq 256 0 0 192 72 400 cm /Im0 Do Q\nq 96 0 0 96 400 120 cm /Im1 Do Q`, { Im0: a, Im1: b });
  files['two-images'] = pdf.bytes();
}

// A page that is one grey JPEG, as a scan is (no text).
{
  const pdf = new Pdf();
  const jpeg = await sharp(greyPattern(400, 300, 120, 90, 60), { raw: { width: 400, height: 300, channels: 1 } }).jpeg({ quality: 80 }).toBuffer();
  const im = pdf.stream('/Type /XObject /Subtype /Image /Width 400 /Height 300 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode', new Uint8Array(jpeg));
  pdf.page('q 400 0 0 300 0 0 cm /Im0 Do Q', { Im0: im }, [400, 300]);
  files['grey-jpeg'] = pdf.bytes();
}

// A page that is one colour JPEG (the browser decodes this one, decision 144).
{
  const pdf = new Pdf();
  const jpeg = await sharp(colourPattern(300, 200), { raw: { width: 300, height: 200, channels: 3 } }).jpeg({ quality: 80 }).toBuffer();
  const im = pdf.stream('/Type /XObject /Subtype /Image /Width 300 /Height 200 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode', new Uint8Array(jpeg));
  pdf.page('q 300 0 0 200 0 0 cm /Im0 Do Q', { Im0: im }, [300, 200]);
  files['colour-jpeg'] = pdf.bytes();
}

// Text only, two pages.
{
  const pdf = new Pdf();
  pdf.page(text(['Text only, first page.', 'No pictures here.']));
  pdf.page(text(['Text only, second page.']));
  files['text-only'] = pdf.bytes();
}

// No text and no image: flat shapes only.
{
  const pdf = new Pdf();
  pdf.page('0.2 g 72 500 200 120 re f\n0.6 g 320 300 150 150 re f\n0 0 1 RG 4 w 100 100 m 500 200 l S');
  files.textless = pdf.bytes();
}

mkdirSync(out, { recursive: true });
for (const [name, bytes] of Object.entries(files)) {
  if (bytes.length >= 50_000) throw new Error(`${name}.pdf is ${bytes.length} bytes, over the 50 KB a fixture may be`);
  writeFileSync(`${out}/${name}.pdf`, bytes);
  console.log(`${name}.pdf ${bytes.length} bytes`);
}
