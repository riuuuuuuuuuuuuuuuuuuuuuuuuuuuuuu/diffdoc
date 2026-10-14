// Test helpers: build PDF files by hand, in code. Used by tests only.

export interface FixtureText {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly size?: number;
  /** Draw it in a second font, ZapfDingbats (for bullets), instead of Helvetica. */
  readonly dingbats?: boolean;
}

export interface FixturePage {
  readonly texts: readonly FixtureText[];
  readonly width?: number;
  readonly height?: number;
  readonly rotate?: number;
  /** Extra entries for the page dictionary, e.g. "/Annots [7 0 R]". */
  readonly extra?: string;
  /** Replaces the content stream: its bytes (Latin-1) and a /Filter, to make a broken page. */
  readonly rawContent?: { readonly data: string; readonly filter?: string };
}

export interface FixturePdf {
  readonly pages: readonly FixturePage[];
  /** Entries of the Info dictionary, already written as PDF (e.g. "/Title (Plan)"). */
  readonly info?: string;
  /** Extra entries for the catalog, e.g. "/OpenAction 9 0 R". */
  readonly catalogExtra?: string;
  /** Extra objects, in order after the generated ones; "N" in the text is replaced by the object number. */
  readonly objects?: readonly string[];
  /** What the page tree says its /Count is, when it should lie. */
  readonly claimedCount?: number;
  /** Extra entries for the trailer, e.g. an /Encrypt reference. */
  readonly trailerExtra?: string;
  /** A /Differences array for the font, e.g. "[128 /fi]", to reach glyphs WinAnsi lacks. */
  readonly differences?: string;
}

/** A PDF string: backslashes and parentheses escaped. Text must be Latin-1 (WinAnsi). */
const pdfString = (s: string) => `(${s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')})`;

/** Bytes of a string whose characters are all below 256. */
const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

/**
 * A PDF with one Helvetica font. Object numbers: 1 catalog, 2 page tree,
 * 3 font, 4 info, then each page and its content stream, then `objects`.
 */
export function buildPdf(spec: FixturePdf): Uint8Array {
  const objects: string[] = [];
  const pageNumbers: number[] = [];
  let next = 5;
  const pageObjects: string[] = [];
  // ZapfDingbats, only when a text uses it: the last object, so no other object number moves.
  const dingbats = spec.pages.some((p) => p.texts.some((t) => t.dingbats)) ? 5 + 2 * spec.pages.length + (spec.objects ?? []).length : 0;
  const fonts = `/F1 3 0 R${dingbats ? ` /F2 ${dingbats} 0 R` : ''}`;
  for (const page of spec.pages) {
    const pageNumber = next++;
    const contentNumber = next++;
    pageNumbers.push(pageNumber);
    const ops = page.rawContent?.data ?? page.texts.map((t) => `BT /F${t.dingbats ? 2 : 1} ${t.size ?? 12} Tf ${t.x} ${t.y} Td ${pdfString(t.text)} Tj ET`).join('\n');
    const filter = page.rawContent?.filter ? ` /Filter ${page.rawContent.filter}` : '';
    pageObjects.push(
      `${pageNumber} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width ?? 595} ${page.height ?? 842}]`
      + `${page.rotate ? ` /Rotate ${page.rotate}` : ''} /Resources << /Font << ${fonts} >> >> /Contents ${contentNumber} 0 R ${page.extra ?? ''}>>\nendobj\n`,
      `${contentNumber} 0 obj\n<< /Length ${ops.length}${filter} >>\nstream\n${ops}\nendstream\nendobj\n`,
    );
  }
  const extraObjects = (spec.objects ?? []).map((o) => {
    const n = next++;
    return `${n} 0 obj\n${o.replaceAll('N 0 R', `${n} 0 R`)}\nendobj\n`;
  });
  objects.push(
    `1 0 obj\n<< /Type /Catalog /Pages 2 0 R ${spec.catalogExtra ?? ''}>>\nendobj\n`,
    `2 0 obj\n<< /Type /Pages /Kids [${pageNumbers.map((n) => `${n} 0 R`).join(' ')}] /Count ${spec.claimedCount ?? pageNumbers.length} >>\nendobj\n`,
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding ${spec.differences
      ? `<< /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences ${spec.differences} >>` : '/WinAnsiEncoding'} >>\nendobj\n`,
    `4 0 obj\n<< ${spec.info ?? ''} >>\nendobj\n`,
    ...pageObjects,
    ...extraObjects,
    ...(dingbats ? [`${dingbats} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /ZapfDingbats >>\nendobj\n`] : []),
  );
  let body = '%PDF-1.7\n%âãÏÓ\n';
  const offsets: number[] = [];
  for (const o of objects) {
    offsets.push(body.length);
    body += o;
  }
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R ${spec.trailerExtra ?? ''}>>\nstartxref\n${xref}\n%%EOF\n`;
  return latin1(body);
}
