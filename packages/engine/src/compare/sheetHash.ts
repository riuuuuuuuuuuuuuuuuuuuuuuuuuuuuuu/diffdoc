// Keys as numbers for lining up the rows and the columns of two sheets (Stage 14 Part G1).
//
// A key is two 32-bit hashes kept as one number of 53 bits, so a row of many cells has a short key
// and no text is built for it. Two lines with the same key are taken as the same line when the
// lines are lined up; the cell pass then compares every pair of cells by its own rules
// (compare/sheetValues.ts), so a key that two different lines happen to share can pair the wrong
// lines and never hide a change.

const FLOAT = new Float64Array(1);
const WORDS = new Uint32Array(FLOAT.buffer);

/** Mixes numbers and texts into a key. One mixer is reset and used again, so no object is made for each key. */
export class Mixer {
  private a = 0;
  private b = 0;

  reset(): this {
    this.a = 0x811c9dc5;
    this.b = 0x9747b28c;
    return this;
  }

  /** A whole number that fits in 32 bits. */
  int(n: number): this {
    this.a = Math.imul(this.a ^ (n & 0xffff), 0x01000193);
    this.a = Math.imul(this.a ^ (n >>> 16), 0x01000193);
    this.b = Math.imul(this.b ^ n, 0x5bd1e995);
    this.b ^= this.b >>> 15;
    return this;
  }

  /** Any number, by its two 32-bit words. */
  num(n: number): this {
    FLOAT[0] = n;
    return this.int(WORDS[0]!).int(WORDS[1]!);
  }

  /** A text, each of its characters, and then a mark, so "ab" + "c" is not "a" + "bc". */
  text(t: string): this {
    let a = this.a;
    let b = this.b;
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193);
      b = Math.imul(b ^ c, 0x5bd1e995);
      b ^= b >>> 15;
    }
    this.a = a;
    this.b = b;
    return this.int(0x7fff_fffe);
  }

  /** The key: a whole number from 1 to 2^53 - 1 (0 is kept for "no value" and for an empty run). */
  get value(): number {
    return (this.a >>> 0) * 2_097_152 + (this.b >>> 11) || 1;
  }
}
