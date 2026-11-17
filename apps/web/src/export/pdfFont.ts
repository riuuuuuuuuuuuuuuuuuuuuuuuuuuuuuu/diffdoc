// The font of the PDF report (Stage 9 Part E1, plan decision 7 and the owner's answer of
// 2026-11-16): Noto Sans Regular, one TTF file, fetched from our own origin
// (/fonts/NotoSans-Regular.ttf) and served beside its OFL licence.
//
// The PDF maker embeds a subset of the font, so the report's text is real text: it can be
// selected and searched. The font holds Latin, Greek and Cyrillic. A character it does not
// hold is drawn by the browser into a small picture (pdfText.ts), so it stays readable, but it
// is a picture in the PDF (plan decision 7 (c)).
import { LoadFailure } from '@diffdoc/engine';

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

/**
 * Whether a character carries a direction of its own: a letter, a digit or a mark. Everything else
 * (a full stop, a comma, a bracket, a space) is neutral: it takes the direction of the run it is in.
 */
export function isStrong(character: string): boolean {
  return /[\p{L}\p{N}\p{M}]/u.test(character);
}

/** One run of a line: the text the font holds, and the text it does not. */
export interface TextRun {
  readonly text: string;
  /** True when the font does not hold it: it is drawn as a picture. */
  readonly picture: boolean;
}

/**
 * The runs of a line of text: the text the font holds, and the text it does not.
 *
 * A character that carries no direction of its own (a full stop, a comma, a bracket, a space) stays
 * in the run it follows: the full stop of an Arabic sentence is drawn with the sentence, so it is
 * at the end of it and not at the end of the line (the owner's fix of 2026-11-16).
 *
 * A character the font **cannot** draw (the arrows, "→" and "↵") cannot join a text run: the font
 * has no glyph for it and the run would come out with a hole in it. It is drawn as a picture of its
 * own, the way the E1 sample drew it, so it is visible (the owner's fix of 2026-11-16, the second
 * round: the arrows were missing from the report).
 */
export function textRuns(text: string, cmap: ReadonlySet<number>): TextRun[] {
  const out: TextRun[] = [];
  let current = '';
  let picture: boolean | undefined;
  const flush = () => {
    if (current) out.push({ text: current, picture: picture ?? false });
    current = '';
  };
  for (const character of text) {
    const codePoint = character.codePointAt(0)!;
    if (isStrong(character)) {
      const isPicture = !canDrawAsText(codePoint, cmap);
      if (picture === undefined) picture = isPicture;
      else if (isPicture !== picture) {
        flush();
        picture = isPicture;
      }
    } else {
      const drawable = canDrawAsText(codePoint, cmap);
      if (!drawable && picture === false) {
        // The font cannot draw it and the run is text: the run would have a hole in it. The
        // character starts a picture of its own, so it is visible.
        flush();
        picture = true;
      } else if (picture === undefined) {
        // A neutral character before any strong one: it takes the kind of the run that follows, or
        // its own when the font cannot draw it (the arrows of the Text View, for instance).
        picture = !drawable;
      }
    }
    current += character;
  }
  flush();
  return out;
}

/** The font's bytes, from our own origin. */
export async function fetchPdfFont(url: string = PDF_FONT_URL): Promise<Uint8Array> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch (error) {
    // The font could not be fetched: the network, not the user's file, is the problem
    // (Stage 10 Part B, decision 186).
    throw new LoadFailure(`The PDF report's font could not be loaded: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (!response.ok) throw new LoadFailure(`The PDF report's font: ${url} gave HTTP ${response.status}`);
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
