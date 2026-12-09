// The code page of an RTF file (Stage 13 Part D; docs/STAGE13_PLAN.md section 3.2).
//
// An RTF is a byte format: a text byte and a `\'hh` byte mean a character of the code page the
// file declares, so the reader must decode the bytes through that code page. The file declares it
// in the header:
// - `\ansicpgN` names a Windows code page, and it wins;
// - without it, `\ansi` (the Windows ANSI code page, 1252), `\mac` (Macintosh Roman), `\pc`
//   (IBM PC 437) and `\pca` (IBM PC 850) name the family.
// The bytes are decoded with TextDecoder, which knows the labels of the WHATWG Encoding Standard
// (the same set in Node and in the browsers, measured in review-shots/s13-d).
//
// A code page TextDecoder does not know is NOT refused: its bytes are read one byte per character
// (the byte's own value as the code point), which never fails and never throws. Nothing the user
// sees is refused for a code page, and no message is added.

import { latin1 } from './lexer.ts';

/** The families `\ansi`, `\mac`, `\pc` and `\pca` name. */
export type Charset = 'ansi' | 'mac' | 'pc' | 'pca';

/**
 * The TextDecoder label of each code page an RTF may declare with `\ansicpgN`. Only labels of the
 * WHATWG Encoding Standard are here: a code page with no label falls back to one byte per
 * character. 28591 to 28605 are the ISO 8859 parts as Windows numbers them.
 */
export const CODE_PAGE_LABELS: Readonly<Record<number, string>> = {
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

/** The label of a declared code page, or undefined when TextDecoder has no label for it. */
export function labelFor(codePage: number | undefined, charset: Charset | undefined): string | undefined {
  if (codePage !== undefined) return CODE_PAGE_LABELS[codePage];
  if (charset === 'mac') return 'macintosh';
  if (charset === 'ansi' || charset === undefined) return 'windows-1252';
  // `\pc` is code page 437 and `\pca` is code page 850: neither is in the Encoding Standard.
  return undefined;
}

export interface Decoder {
  /** Decodes a run of bytes of the file's code page. */
  readonly decode: (bytes: Uint8Array) => string;
  /** The label TextDecoder was asked for, or "one byte per character" for the fallback. */
  readonly label: string;
  /** False when the code page has no label and the bytes are read one byte per character. */
  readonly supported: boolean;
}

/** The decoder of a file that declares `codePage` (`\ansicpgN`) and `charset` (`\ansi` and the rest). */
export function decoderFor(codePage: number | undefined, charset: Charset | undefined): Decoder {
  const label = labelFor(codePage, charset);
  if (label === undefined) return { decode: latin1, label: 'one byte per character', supported: false };
  try {
    const decoder = new TextDecoder(label);
    return { decode: (bytes) => decoder.decode(bytes), label, supported: true };
  } catch {
    // A label this TextDecoder does not know (an old browser without the full set): the same
    // fallback, never a thrown error.
    return { decode: latin1, label: 'one byte per character', supported: false };
  }
}
