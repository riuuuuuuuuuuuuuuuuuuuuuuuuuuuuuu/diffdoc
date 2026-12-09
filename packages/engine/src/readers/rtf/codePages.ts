// The code page of an RTF file (Stage 13 Part D; docs/STAGE13_PLAN.md section 3.2).
//
// An RTF is a byte format: a text byte and a `\'hh` byte mean a character of the code page the
// file declares, so the reader must decode the bytes through that code page. The file declares it
// in the header:
// - `\ansicpgN` names a Windows code page, and it wins;
// - without it, `\ansi` (the Windows ANSI code page, 1252), `\mac` (Macintosh Roman), `\pc`
//   (IBM PC 437) and `\pca` (IBM PC 850) name the family.
//
// A code page's bytes are decoded in one of three ways:
// - by TextDecoder, for every code page that has a label in the WHATWG Encoding Standard (the same
//   set in Node and in the browsers, measured in review-shots/s13-d and review-shots/s13-d-r2);
// - by one of our own two tables, for code page 437 (`\pc`, `\ansicpg437`) and code page 850
//   (`\pca`, `\ansicpg850`), which the Encoding Standard has no label for;
// - one byte per character (the byte's own value as the code point), for a code page that has
//   neither a label nor a table. That never fails and never throws, so no file is refused for its
//   code page and no message is added.

import { latin1 } from './lexer.ts';

/** The families `\ansi`, `\mac`, `\pc` and `\pca` name. */
export type Charset = 'ansi' | 'mac' | 'pc' | 'pca';

/**
 * The TextDecoder label of each code page an RTF may declare with `\ansicpgN` that the WHATWG
 * Encoding Standard has a label for. 28591 to 28605 are the ISO 8859 parts as Windows numbers
 * them; 866 is the DOS Cyrillic code page, whose label in the standard is `ibm866`.
 */
export const CODE_PAGE_LABELS: Readonly<Record<number, string>> = {
  866: 'ibm866',
  874: 'windows-874',
  932: 'shift_jis',
  936: 'gbk',
  949: 'euc-kr',
  950: 'big5',
  1200: 'utf-16le',
  1201: 'utf-16be',
  1250: 'windows-1250',
  1251: 'windows-1251',
  1252: 'windows-1252',
  1253: 'windows-1253',
  1254: 'windows-1254',
  1255: 'windows-1255',
  1256: 'windows-1256',
  1257: 'windows-1257',
  1258: 'windows-1258',
  10000: 'macintosh',
  20127: 'us-ascii',
  20866: 'koi8-r',
  21866: 'koi8-u',
  28591: 'iso-8859-1',
  28592: 'iso-8859-2',
  28593: 'iso-8859-3',
  28594: 'iso-8859-4',
  28595: 'iso-8859-5',
  28596: 'iso-8859-6',
  28597: 'iso-8859-7',
  28598: 'iso-8859-8',
  28599: 'iso-8859-9',
  28600: 'iso-8859-10',
  28603: 'iso-8859-13',
  28604: 'iso-8859-14',
  28605: 'iso-8859-15',
  65001: 'utf-8',
};

/**
 * Code page 437 (the IBM PC US code page, `\pc`), bytes 0x80 to 0xFF: 128 characters.
 *
 * The Encoding Standard has no label for it, so this table is ours. It was built from Python's own
 * `cp437` codec, which follows the Unicode Consortium's mapping tables
 * (`bytes(range(128, 256)).decode('cp437')`; the raw output is in
 * review-shots/s13-d-r2/python-code-page-tables.txt). Bytes 0x00 to 0x7F are ASCII.
 */
const CP437_HIGH =
  'Çüéâäàåç'
  + 'êëèïîìÄÅ'
  + 'ÉæÆôöòûù'
  + 'ÿÖÜ¢£¥₧ƒ'
  + 'áíóúñÑªº'
  + '¿⌐¬½¼¡«»'
  + '░▒▓│┤╡╢╖'
  + '╕╣║╗╝╜╛┐'
  + '└┴┬├─┼╞╟'
  + '╚╔╩╦╠═╬╧'
  + '╨╤╥╙╘╒╓╫'
  + '╪┘┌█▄▌▐▀'
  + 'αßΓπΣσµτ'
  + 'ΦΘΩδ∞φε∩'
  + '≡±≥≤⌠⌡÷≈'
  + '°∙·√ⁿ²■ ';

/**
 * Code page 850 (the IBM PC Latin-1 code page, `\pca`), bytes 0x80 to 0xFF: 128 characters.
 *
 * Built the same way, from Python's own `cp850` codec
 * (`bytes(range(128, 256)).decode('cp850')`; the raw output is in
 * review-shots/s13-d-r2/python-code-page-tables.txt). Bytes 0x00 to 0x7F are ASCII.
 */
const CP850_HIGH =
  'Çüéâäàåç'
  + 'êëèïîìÄÅ'
  + 'ÉæÆôöòûù'
  + 'ÿÖÜø£Ø×ƒ'
  + 'áíóúñÑªº'
  + '¿®¬½¼¡«»'
  + '░▒▓│┤ÁÂÀ'
  + '©╣║╗╝¢¥┐'
  + '└┴┬├─┼ãÃ'
  + '╚╔╩╦╠═╬¤'
  + 'ðÐÊËÈıÍÎ'
  + 'Ï┘┌█▄¦Ì▀'
  + 'ÓßÔÒõÕµþ'
  + 'ÞÚÛÙýÝ¯´'
  + '­±‗¾¶§÷¸'
  + '°¨·¹³²■ ';

/** The two code pages this reader decodes with its own table, by number. */
const TABLES: Readonly<Record<number, { readonly name: string; readonly high: string }>> = {
  437: { name: 'code page 437 (our own table)', high: CP437_HIGH },
  850: { name: 'code page 850 (our own table)', high: CP850_HIGH },
};

/** A decoder over one of the two tables: ASCII below 0x80, the table's own character above it. */
const tableDecoder = (high: string) => (bytes: Uint8Array): string => {
  let out = '';
  for (const byte of bytes) out += byte < 0x80 ? String.fromCharCode(byte) : high.charAt(byte - 0x80);
  return out;
};

/** The table of a declared code page, or undefined when this reader has no table for it. */
export function tableFor(codePage: number | undefined, charset: Charset | undefined): { readonly name: string; readonly high: string } | undefined {
  if (codePage !== undefined) return TABLES[codePage];
  if (charset === 'pc') return TABLES[437];
  if (charset === 'pca') return TABLES[850];
  return undefined;
}

/** The TextDecoder label of a declared code page, or undefined when it has none. */
export function labelFor(codePage: number | undefined, charset: Charset | undefined): string | undefined {
  if (codePage !== undefined) return CODE_PAGE_LABELS[codePage];
  if (charset === 'mac') return 'macintosh';
  if (charset === 'ansi' || charset === undefined) return 'windows-1252';
  // `\pc` and `\pca` are decoded by the two tables above, never by TextDecoder.
  return undefined;
}

export interface Decoder {
  /** Decodes a run of bytes of the file's code page. */
  readonly decode: (bytes: Uint8Array) => string;
  /** What decodes the bytes: a TextDecoder label, one of our two tables, or the fallback. */
  readonly label: string;
  /** False only for the fallback, which reads one byte per character. */
  readonly supported: boolean;
  /** Where the mapping comes from. */
  readonly source: 'TextDecoder' | 'table' | 'fallback';
}

/** The decoder of a file that declares `codePage` (`\ansicpgN`) and `charset` (`\ansi` and the rest). */
export function decoderFor(codePage: number | undefined, charset: Charset | undefined): Decoder {
  const table = tableFor(codePage, charset);
  if (table) return { decode: tableDecoder(table.high), label: table.name, supported: true, source: 'table' };
  const label = labelFor(codePage, charset);
  if (label === undefined) return { decode: latin1, label: 'one byte per character', supported: false, source: 'fallback' };
  try {
    const decoder = new TextDecoder(label);
    return { decode: (bytes) => decoder.decode(bytes), label, supported: true, source: 'TextDecoder' };
  } catch {
    // A label this TextDecoder does not know (an old browser without the full set): the same
    // fallback, never a thrown error.
    return { decode: latin1, label: 'one byte per character', supported: false, source: 'fallback' };
  }
}
