// Builds the answer key's hostile files that are too big to keep in the
// repository (Stage 10 Part C, plan decision 4 and the owner's answer 4).
//
// Every file is built on demand, is deterministic, and is ignored by git. The
// answer key calls ensureHostileFiles() before it runs, the way it calls
// ensureOversizedPdf() for unsafe-05.
//
//   node scripts/build-hostile-files.mjs
//
// The list of files is the "script" rows of review-shots/s10-c0.md:
//   unsafe-14-txt-over-limit             2.1 MB of text (over the 2 MB text limit, 12.35)
//   unsafe-17-md-over-limit              10.1 MB of Markdown (over the same limit)
//   unsafe-19-md-deep-nesting-at-limit   the 1,000-deep nesting, as near 10 MB as it fits
//   unsafe-21-docx-over-limit            a Word file of 51 MB (over the 50 MB file limit)
//   unsafe-25-pdf-too-many-pages         412 pages, under the 50 MB limit)
//   unsafe-36-svg-over-limit             10.1 MB of SVG (over the 10 MB SVG limit)
//   unsafe-38-svg-too-many-elements      100,001 elements in one SVG
//
// And the Markdown files of the 1 MB limit (SPEC Stage 10 decision 188):
//   md-05-just-over-limit                1,000,001 bytes of Markdown (over the 1 MB limit)
//   md-06-too-complex-links              1,000,000 bytes of "[a]" (the parser never finishes)
//   md-07-too-complex-nesting            1,000,000 bytes of the depth-8 block (never finishes)
//   md-08-one-mb                         1,000,000 bytes of ordinary Markdown, twice
//
// And the RTF file of Stage 13 Part H (docs/STAGE13_PLAN.md section 9):
//   unsafe-55-rtf-huge-bin               an RTF whose \bin group holds 50,000,000 NUL bytes

import { existsSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pairs = join(root, 'answer-key/pairs');

/** The sizes the messages name (SPEC section 7: MB means 1,000,000 bytes). */
const OVER_TEXT_BYTES = 2_100_000;
// The Markdown pair is over the 1 MB Markdown limit, which is not the text limit: its size does
// not change with 12.35.
const OVER_MD_BYTES = 10_100_000;
const OVER_ANY_BYTES = 51_000_000;
const DEEP_MD_BYTES = 9_900_000;
const OVER_SVG_BYTES = 10_100_000;
const PDF_PAGES = 412;
const SVG_ELEMENTS = 100_001;
/** The Markdown limit (SPEC Stage 10 decision 188): 1 MB. */
const MD_BYTES = 1_000_000;
const MD_OVER_BYTES = 1_000_001;
/**
 * The 50 MB `\bin` group of `unsafe-55-rtf-huge-bin` (Stage 13 Part H): the same two strings
 * tools/answer-key/generate.py holds (HUGE_RTF_HEAD and HUGE_RTF_TAIL), around 50,000,000 NUL
 * bytes, so the file is over the 50 MB limit and the front desk refuses it on its size.
 */
const HUGE_BIN_BYTES = 50_000_000;
const HUGE_RTF_HEAD = '{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\pard Kept\\par\\pard{\\pict\\pngblip\\bin50000000 ';
const HUGE_RTF_TAIL = '}\\par}';

/** An RTF whose `\bin` group holds 50,000,000 NUL bytes. */
function hugeBinRtf() {
  return Buffer.concat([
    Buffer.from(HUGE_RTF_HEAD, 'latin1'),
    Buffer.alloc(HUGE_BIN_BYTES),
    Buffer.from(HUGE_RTF_TAIL, 'latin1'),
  ]);
}

/** Write a file unless it is already there with the right size. Returns its size. */
function write(name, bytes, expected) {
  const path = join(pairs, name);
  if (existsSync(path) && statSync(path).size === expected) return expected;
  writeFileSync(path, bytes);
  if (bytes.length !== expected) throw new Error(`${name} is ${bytes.length} bytes, expected ${expected}`);
  return bytes.length;
}

/** A plain text file of exactly `size` bytes. */
function textFile(size, line) {
  const out = Buffer.alloc(size);
  let at = 0;
  while (at < size) at += out.write(line, at, size - at);
  return out;
}

/** The 1,000-level-deep blockquote, one line a level. */
const DEEP_LINES = Array.from({ length: 1000 }, (_, i) => '>'.repeat(i + 1) + ' deep line');

/**
 * The block of the ordinary Markdown file: a heading, a paragraph, a list of three items
 * and a link. It is nine lines long, so the block `n` starts at line 9n + 1 and its
 * paragraph is at line 9n + 3.
 */
function ordinaryBlock(n) {
  const sentence = 'The harbour bridge inspection is on Friday. The weather is fine, and the tide is low. ';
  const paragraph = sentence.repeat(15).trim();
  return [
    `## Notes ${n}`,
    '',
    paragraph,
    '',
    `- first item of section ${n}`,
    `- second item of section ${n}`,
    `- third item of section ${n}`,
    '',
    `See [the notes](https://example.com/notes/${n}) for the rest of the report.`,
    '',
  ].join('\n');
}

/** The block that is changed in the new file of the 1 MB pair: the 101st one. */
const ORDINARY_CHANGE_BLOCK = 100;

/**
 * Ordinary Markdown of exactly `size` bytes: the same block again and again. In the new
 * file one word of the block ORDINARY_CHANGE_BLOCK is changed, so the comparison finds
 * one change, on the line of that block's paragraph. The new word is as long as the old
 * one, so the two files are the same length and the padding at the end is the same.
 */
function ordinaryMarkdown(size, change = false) {
  const out = Buffer.alloc(size);
  let at = 0;
  let n = 0;
  while (at < size) {
    let text = ordinaryBlock(n);
    if (change && n === ORDINARY_CHANGE_BLOCK) text = text.replace('Friday', 'Sunday');
    if (at + text.length > size) break;
    at += out.write(text, at, size - at);
    n++;
  }
  // The last few bytes are a plain line, so the file ends cleanly.
  if (at < size) {
    const room = size - at - 1;
    const filler = 'The harbour bridge inspection is on Friday. '.repeat(Math.ceil(room / 46)).slice(0, room);
    out.write(filler + '\n', at, size - at);
  }
  return out;
}

/**
 * The same nesting as the 1,000-deep file, but eight levels deep and repeated: the shape
 * A of review-shots/s10-c1b.md, which the CommonMark parser never finishes.
 */
const SHAPE_A_LINES = Array.from({ length: 8 }, (_, i) => '>'.repeat(i + 1) + ' deep line');

/** The shape A file of exactly `size` bytes. */
function shapeAMarkdown(size) {
  const out = Buffer.alloc(size);
  let at = 0;
  let line = 0;
  while (at < size) {
    const text = SHAPE_A_LINES[line] + '\n';
    if (at + text.length > size) break;
    at += out.write(text, at, size - at);
    line = (line + 1) % SHAPE_A_LINES.length;
  }
  if (at < size) out.write('x'.repeat(size - at - 1) + '\n', at, size - at);
  return out;
}

/**
 * A file of exactly `size` bytes of "[a]" with no space between the copies: the worst
 * case of the CommonMark parser (the measurements are in review-shots/s10-c1b.md).
 */
function linkMarkdown(size) {
  const out = Buffer.alloc(size);
  let at = 0;
  while (at + 3 <= size - 1) at += out.write('[a]', at, size - at);
  if (at < size) out.write('\n', at, size - at);
  return out;
}

/** The same nesting repeated, as near `size` bytes as it fits. */
function deepMarkdown(size) {
  const out = Buffer.alloc(size);
  let at = 0;
  let line = 0;
  while (at < size) {
    const text = DEEP_LINES[line] + '\n';
    if (at + text.length > size) break;
    at += out.write(text, at, size - at);
    line = (line + 1) % DEEP_LINES.length;
  }
  // The last few bytes are a plain line, so the file ends cleanly.
  if (at < size) out.write('x'.repeat(size - at - 1) + '\n', at, size - at);
  return out;
}

/** An SVG with `count` elements in it (the root counts as one). */function manyElements(count) {
  const head = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">\n';
  const tail = '</svg>\n';
  const rect = '  <rect x="10" y="10" width="4" height="4" fill="#1e6fd9"/>\n';
  return Buffer.from(head + rect.repeat(count - 1) + tail, 'utf8');
}

/** An SVG of exactly `size` bytes. */
function overLimitSvg(size) {
  const head = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">\n';
  const tail = '</svg>\n';
  const rect = '  <rect x="10" y="10" width="4" height="4" fill="#1e6fd9"/>\n';
  let body = '';
  const room = size - head.length - tail.length - 7;
  while (body.length + rect.length <= room) body += rect;
  const pad = size - head.length - body.length - tail.length;
  // The padding is a comment of exactly the bytes that are left: "<!--" + "-" + "-->".
  const comment = '<!--' + '-'.repeat(Math.max(0, pad - 7)) + '-->';
  const out = head + body + comment + tail;
  if (out.length !== size) throw new Error(`SVG is ${out.length} bytes, expected ${size}`);
  return Buffer.from(out, 'utf8');
}

/** The parts of a Word file, with one big media part to make the file large. */
const DOCX_PARTS = {
  '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
</Types>`,
  '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>`,
  'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
<w:p><w:r><w:t>The harbour bridge inspection is on Friday.</w:t></w:r></w:p>
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>
</w:body></w:document>`,
  'word/_rels/document.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`,
  'word/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`,
  'docProps/core.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>DiffDoc answer key</dc:title><dc:creator>DiffDoc answer key generator</dc:creator></cp:coreProperties>`,
  'docProps/app.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">
<Application>DiffDoc answer key generator</Application></Properties>`,
};

/** A Word file of exactly `size` bytes: the parts above and one big media part. */
function overLimitDocx(size) {
  const parts = {};
  for (const [name, text] of Object.entries(DOCX_PARTS)) parts[name] = Buffer.from(text, 'utf8');
  parts['word/media/big.bin'] = Buffer.alloc(0);
  const overhead = zipSync(parts, { level: 0 }).length;
  parts['word/media/big.bin'] = Buffer.alloc(size - overhead, 0x5a);
  return zipSync(parts, { level: 0 });
}

/** A PDF with `pages` pages, each with one line of text. */
function manyPagesPdf(pages) {
  const objects = [];
  const add = (body) => objects.push(body) && objects.length;
  add(null); // 1: the catalog
  add(null); // 2: the page tree
  const font = add(Buffer.from('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'));
  const kids = [];
  for (let n = 1; n <= pages; n++) {
    const content = `BT /F1 11 Tf 72 770 Td (Page ${n}) Tj ET`;
    const contents = add(Buffer.from(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    kids.push(add(Buffer.from(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${contents} 0 R >>`,
    )));
  }
  objects[0] = Buffer.from('<< /Type /Catalog /Pages 2 0 R >>');
  objects[1] = Buffer.from(`<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${pages} >>`);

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

/**
 * Build every hostile file that is not in the repository. Returns what it built.
 * The answer key calls this before it runs.
 */
export function ensureHostileFiles() {
  const built = [];
  built.push(['unsafe-14-txt-over-limit/new.txt',
    write('unsafe-14-txt-over-limit/new.txt',
      textFile(OVER_TEXT_BYTES, 'The harbour bridge inspection is on Friday.\n'), OVER_TEXT_BYTES)]);
  built.push(['unsafe-17-md-over-limit/new.md',
    write('unsafe-17-md-over-limit/new.md',
      textFile(OVER_MD_BYTES, '# Notes\n\nThe harbour bridge inspection is on Friday.\n'), OVER_MD_BYTES)]);
  built.push(['unsafe-19-md-deep-nesting-at-limit/new.md',
    write('unsafe-19-md-deep-nesting-at-limit/new.md', deepMarkdown(DEEP_MD_BYTES), DEEP_MD_BYTES)]);
  built.push(['unsafe-21-docx-over-limit/new.docx',
    write('unsafe-21-docx-over-limit/new.docx', overLimitDocx(OVER_ANY_BYTES), OVER_ANY_BYTES)]);
  const pdf = manyPagesPdf(PDF_PAGES);
  built.push(['unsafe-25-pdf-too-many-pages/new.pdf',
    write('unsafe-25-pdf-too-many-pages/new.pdf', pdf, pdf.length)]);
  built.push(['unsafe-36-svg-over-limit/new.svg',
    write('unsafe-36-svg-over-limit/new.svg', overLimitSvg(OVER_SVG_BYTES), OVER_SVG_BYTES)]);
  const elements = manyElements(SVG_ELEMENTS);
  built.push(['unsafe-38-svg-too-many-elements/new.svg',
    write('unsafe-38-svg-too-many-elements/new.svg', elements, elements.length)]);
  // The Markdown files of the 1 MB limit (SPEC Stage 10 decision 188).
  built.push(['md-05-just-over-limit/new.md',
    write('md-05-just-over-limit/new.md', ordinaryMarkdown(MD_OVER_BYTES), MD_OVER_BYTES)]);
  built.push(['md-06-too-complex-links/new.md',
    write('md-06-too-complex-links/new.md', linkMarkdown(MD_BYTES), MD_BYTES)]);
  built.push(['md-07-too-complex-nesting/new.md',
    write('md-07-too-complex-nesting/new.md', shapeAMarkdown(MD_BYTES), MD_BYTES)]);
  built.push(['md-08-one-mb/old.md',
    write('md-08-one-mb/old.md', ordinaryMarkdown(MD_BYTES), MD_BYTES)]);
  built.push(['md-08-one-mb/new.md',
    write('md-08-one-mb/new.md', ordinaryMarkdown(MD_BYTES, true), MD_BYTES)]);
  // The RTF file of Stage 13 Part H: a 50 MB \bin group (over the 50 MB file limit).
  const huge = hugeBinRtf();
  built.push(['unsafe-55-rtf-huge-bin/new.rtf',
    write('unsafe-55-rtf-huge-bin/new.rtf', huge, huge.length)]);
  return built;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const [name, size] of ensureHostileFiles()) {
    console.log(`${name}: ${size.toLocaleString('en')} bytes`);
  }
}
