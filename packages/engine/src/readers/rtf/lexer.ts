// The byte lexer of an RTF file (Stage 13 Part D; docs/STAGE13_PLAN.md section 3.2 and Part D).
//
// It hands the reader the tokens of the RTF grammar one at a time, from the bytes and nothing
// else: a group start `{`, a group end `}`, a control word (`\b`, `\fs32`, `\u-3913`), a control
// symbol (`\*`, `\\`, `\{`, `\}`), a `\'hh` byte, a run of text bytes, and the N raw bytes of a
// `\binN`. It never recurses, never builds a tree and never holds more than one token.
//
// The rules, from the RTF specification:
// - A control word is a backslash, letters, an optional parameter (`-` and digits) and one
//   optional space that ends it; that space is the delimiter and is not text.
// - A carriage return and a line feed are not text: a file written with other line endings is the
//   same document (the plan's leave-alone pair rtf-13).
// - `\binN` is followed by N raw bytes, NUL bytes included, which are data and never text.
// - `\` followed by a carriage return or a line feed is `\par`.
// - A `\'hh` that is not two hex digits is a symbol, as any other unknown control symbol is.

/** A control word's name is cut after this many letters, so a hostile run of letters cannot grow. */
const MAX_NAME = 32;

const isLetter = (b: number) => (b >= 0x41 && b <= 0x5a) || (b >= 0x61 && b <= 0x7a);
const isDigit = (b: number) => b >= 0x30 && b <= 0x39;
const isHex = (b: number) => isDigit(b) || (b >= 0x41 && b <= 0x46) || (b >= 0x61 && b <= 0x66);
const hexValue = (b: number) => (b <= 0x39 ? b - 0x30 : (b & 0x0f) + 9);

/** One byte per character, for a code page TextDecoder does not know (codePages.ts). */
export const latin1 = (bytes: Uint8Array): string => {
  let out = '';
  for (const byte of bytes) out += String.fromCharCode(byte);
  return out;
};

export type Token =
  | { readonly kind: 'groupStart' }
  | { readonly kind: 'groupEnd' }
  | { readonly kind: 'control'; readonly name: string; readonly param: number | undefined }
  | { readonly kind: 'symbol'; readonly byte: number }
  | { readonly kind: 'hex'; readonly byte: number }
  | { readonly kind: 'text'; readonly bytes: Uint8Array }
  | { readonly kind: 'bin'; readonly data: Uint8Array }
  | { readonly kind: 'end' };

export class RtfLexer {
  private readonly bytes: Uint8Array;
  private at = 0;
  /** How many bytes of a `\binN` are still to be handed over. */
  private bin = 0;
  /** True when a `\binN` ran past the end of the file: the file is cut short. */
  truncated = false;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  private skipBreaks(): void {
    while (this.at < this.bytes.length) {
      const b = this.bytes[this.at]!;
      if (b !== 0x0d && b !== 0x0a) return;
      this.at++;
    }
  }

  next(): Token {
    const bytes = this.bytes;
    if (this.bin > 0) {
      const count = Math.min(this.bin, bytes.length - this.at);
      const data = bytes.subarray(this.at, this.at + count);
      this.at += count;
      if (count < this.bin) this.truncated = true;
      this.bin = 0;
      return { kind: 'bin', data };
    }
    for (;;) {
      this.skipBreaks();
      if (this.at >= bytes.length) return { kind: 'end' };
      const b = bytes[this.at]!;
      if (b === 0x7b) { this.at++; return { kind: 'groupStart' }; }
      if (b === 0x7d) { this.at++; return { kind: 'groupEnd' }; }
      if (b === 0x5c) return this.control();
      const start = this.at;
      while (this.at < bytes.length) {
        const c = bytes[this.at]!;
        if (c === 0x7b || c === 0x7d || c === 0x5c || c === 0x0d || c === 0x0a) break;
        this.at++;
      }
      if (this.at > start) return { kind: 'text', bytes: bytes.subarray(start, this.at) };
    }
  }

  /** A backslash and what follows it. */
  private control(): Token {
    const bytes = this.bytes;
    this.at++;
    if (this.at >= bytes.length) return { kind: 'end' };
    const c = bytes[this.at]!;
    if (isLetter(c)) {
      const start = this.at;
      while (this.at < bytes.length && isLetter(bytes[this.at]!) && this.at - start < MAX_NAME) this.at++;
      const name = latin1(bytes.subarray(start, this.at));
      let negative = false;
      if (this.at < bytes.length && bytes[this.at] === 0x2d) { negative = true; this.at++; }
      const digits = this.at;
      while (this.at < bytes.length && isDigit(bytes[this.at]!)) this.at++;
      let param: number | undefined;
      if (this.at > digits) {
        const value = Number(latin1(bytes.subarray(digits, this.at)));
        param = Number.isSafeInteger(value) ? (negative ? -value : value) : undefined;
      } else if (negative) this.at--;
      // One space after a control word ends it; it is not text.
      if (this.at < bytes.length && bytes[this.at] === 0x20) this.at++;
      if (name === 'bin') this.bin = param !== undefined && param > 0 ? param : 0;
      return { kind: 'control', name, param };
    }
    if (c === 0x27) {
      const first = bytes[this.at + 1];
      const second = bytes[this.at + 2];
      if (first !== undefined && second !== undefined && isHex(first) && isHex(second)) {
        this.at += 3;
        return { kind: 'hex', byte: (hexValue(first) << 4) | hexValue(second) };
      }
      this.at++;
      return { kind: 'symbol', byte: c };
    }
    this.at++;
    // A backslash and a line break is `\par` (the RTF specification).
    if (c === 0x0d || c === 0x0a) return { kind: 'control', name: 'par', param: undefined };
    return { kind: 'symbol', byte: c };
  }
}
