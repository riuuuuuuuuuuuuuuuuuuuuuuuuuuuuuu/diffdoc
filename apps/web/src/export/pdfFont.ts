// The font of the PDF report (Stage 9 Part E1, plan decision 7 and the owner's answer of
// 2026-11-16): Noto Sans Regular, one TTF file, fetched from our own origin
// (/fonts/NotoSans-Regular.ttf) and served beside its OFL licence.
//
// The PDF maker embeds a subset of the font, so the report's text is real text: it can be
// selected and searched. The font holds Latin, Greek and Cyrillic. A character it does not
// hold is drawn by the browser into a small picture (pdfText.ts), so it stays readable, but it
// is a picture in the PDF (plan decision 7 (c)).

/** Where the font is served from our own origin. */
export const PDF_FONT_URL = '/fonts/NotoSans-Regular.ttf';

/** The name the font is registered under in the PDF. */
export const PDF_FONT_NAME = 'NotoSans';

/** The name the font's file has inside the PDF. */
export const PDF_FONT_FILE = 'NotoSans-Regular.ttf';

/**
 * The scripts the report draws as real text: the ones that need no shaping, so the words of the
 * PDF are the words of the file. Everything else (Chinese, Japanese, Arabic, Hindi, ...) is
 * drawn as a picture by the browser.
 */
export const SIMPLE_SCRIPT_RANGES: readonly (readonly [number, number])[] = [
  [0x0020, 0x007e], // Latin
  [0x00a0, 0x00ff], // Latin-1 supplement (and the spacing dot "·")
  [0x0100, 0x017f], // Latin extended-A
  [0x0180, 0x024f], // Latin extended-B
  [0x0370, 0x03ff], // Greek
  [0x1f00, 0x1fff], // Greek extended
  [0x0400, 0x04ff], // Cyrillic
  [0x0500, 0x052f], // Cyrillic supplement
  [0x2010, 0x2027], // dashes, quotes, ellipsis
  [0x2030, 0x205e], // per mille, primes, spaces
  [0x20a0, 0x20bf], // currency signs
  [0x2100, 0x214f], // letterlike symbols ("№", "™")
  [0x2190, 0x21ff], // arrows ("→", "↵"), the ones the font holds
  [0x2200, 0x22ff], // mathematical operators ("×", "±", "≤")
];

/**
 * The characters a TrueType font holds, from its cmap table. The PDF maker needs this to know
 * which characters it may write as text: a character the font does not hold would come out as an
 * empty box, so it is drawn as a picture instead.
 */
export function fontCmap(bytes: Uint8Array): Set<number> {
  const set = new Set<number>();
  if (bytes.byteLength < 12) return set;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tables = view.getUint16(4);
  let cmap = 0;
  for (let i = 0; i < tables; i++) {
    const at = 12 + i * 16;
    if (at + 16 > bytes.byteLength) break;
    const tag = String.fromCharCode(bytes[at]!, bytes[at + 1]!, bytes[at + 2]!, bytes[at + 3]!);
    if (tag === 'cmap') cmap = view.getUint32(at + 8);
  }
  if (!cmap || cmap + 4 > bytes.byteLength) return set;
  const count = view.getUint16(cmap + 2);
  // The best subtable: format 12 (the whole Unicode range) if the font has one, else format 4.
  let best = 0;
  let bestFormat = 0;
  for (let i = 0; i < count; i++) {
    const at = cmap + 4 + i * 8;
    if (at + 8 > bytes.byteLength) break;
    const offset = cmap + view.getUint32(at + 4);
    if (offset + 4 > bytes.byteLength) continue;
    const format = view.getUint16(offset);
    if (format === 12) { best = offset; bestFormat = 12; }
    else if (format === 4 && bestFormat !== 12) { best = offset; bestFormat = 4; }
  }
  if (bestFormat === 12) {
    const groups = view.getUint32(best + 12);
    for (let i = 0; i < groups; i++) {
      const at = best + 16 + i * 12;
      if (at + 12 > bytes.byteLength) break;
      const start = view.getUint32(at);
      const end = view.getUint32(at + 4);
      for (let c = start; c <= end; c++) set.add(c);
    }
  } else if (bestFormat === 4) {
    const segments = view.getUint16(best + 6) / 2;
    const ends = best + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const ranges = deltas + segments * 2;
    for (let s = 0; s < segments; s++) {
      const end = view.getUint16(ends + s * 2);
      const start = view.getUint16(starts + s * 2);
      const delta = view.getInt16(deltas + s * 2);
      const rangeOffset = view.getUint16(ranges + s * 2);
      if (start === 0xffff) continue;
      for (let c = start; c <= end; c++) {
        let glyph = 0;
        if (rangeOffset === 0) glyph = (c + delta) & 0xffff;
        else {
          const at = ranges + s * 2 + rangeOffset + (c - start) * 2;
          if (at + 2 > bytes.byteLength) break;
          glyph = view.getUint16(at);
          if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
        }
        if (glyph !== 0) set.add(c);
      }
    }
  }
  return set;
}

/** Whether a character may be written as real text: the font holds it and it needs no shaping. */
export function canDrawAsText(codePoint: number, cmap: ReadonlySet<number>): boolean {
  if (!cmap.has(codePoint)) return false;
  return SIMPLE_SCRIPT_RANGES.some(([from, to]) => codePoint >= from && codePoint <= to);
}

/** One run of a line: the text the font holds, and the text it does not. */
export interface TextRun {
  readonly text: string;
  /** True when the font does not hold it: it is drawn as a picture. */
  readonly picture: boolean;
}

/** The runs of a line of text: the text the font holds, and the text it does not. */
export function textRuns(text: string, cmap: ReadonlySet<number>): TextRun[] {
  const out: TextRun[] = [];
  let current = '';
  let picture: boolean | undefined;
  for (const character of text) {
    const codePoint = character.codePointAt(0)!;
    // A space belongs to the run it is in: the space between two words of a script the font
    // does not hold is drawn with them, so the words keep their distance.
    const space = character === ' ' || character === '\t';
    const isPicture = space ? (picture ?? false) : !canDrawAsText(codePoint, cmap);
    if (picture === undefined) picture = isPicture;
    if (isPicture !== picture) {
      out.push({ text: current, picture });
      current = '';
      picture = isPicture;
    }
    current += character;
  }
  if (current) out.push({ text: current, picture: picture ?? false });
  return out;
}

/** The font's bytes, from our own origin. */
export async function fetchPdfFont(url: string = PDF_FONT_URL): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`The PDF report's font: ${url} gave HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Bytes as base64, the way jsPDF takes a font. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
