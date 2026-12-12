// The piece table of a Word 97-2003 file and the text it points at ([MS-DOC] 2.9.38 Clx,
// 2.9.198 Pcdt, 2.8.35 PlcPcd, 2.9.73 FcCompressed and 2.4.1 Retrieving Text).
//
// The text is not stored contiguously: the Clx in the Table stream holds a PlcPcd, whose `aCP`
// array gives the character position where each piece starts and whose `aPcd` array gives, for
// each piece, an FcCompressed that says where its bytes sit in the `WordDocument` stream and
// whether they are 16-bit Unicode or compressed 8-bit characters.
//
// Retrieving Text (2.4.1) defines the two rules this file implements:
// - when `fCompressed` is zero, the character at `cp` is the 16-bit character at offset
//   `fc + 2 * (cp - aCP[i])`;
// - when `fCompressed` is one, the character at `cp` is the 8-bit character at offset
//   `fc / 2 + (cp - aCP[i])`, unless it is one of the values FcCompressed maps to a Unicode
//   character.

import { damaged } from '../refusal.ts';

/** The compressed bytes FcCompressed maps to a Unicode character ([MS-DOC] 2.9.73). */
const COMPRESSED_MAP: Readonly<Record<number, number>> = {
  0x82: 0x201a, 0x83: 0x0192, 0x84: 0x201e, 0x85: 0x2026, 0x86: 0x2020, 0x87: 0x2021,
  0x88: 0x02c6, 0x89: 0x2030, 0x8a: 0x0160, 0x8b: 0x2039, 0x8c: 0x0152,
  0x91: 0x2018, 0x92: 0x2019, 0x93: 0x201c, 0x94: 0x201d, 0x95: 0x2022, 0x96: 0x2013,
  0x97: 0x2014, 0x98: 0x02dc, 0x99: 0x2122, 0x9a: 0x0161, 0x9b: 0x203a, 0x9c: 0x0153,
  0x9f: 0x0178,
};

/** One piece: the character positions it covers and where its bytes are. */
interface Piece {
  readonly cpFirst: number;
  /** The character position just past the piece's last character. */
  readonly cpLim: number;
  /** The offset in the WordDocument stream of the piece's first character. */
  readonly offset: number;
  readonly compressed: boolean;
}

export class PieceTable {
  private readonly pieces: readonly Piece[];
  /** The character position one past the last character of the text. */
  readonly last: number;

  constructor(table: Uint8Array, fc: number, lcb: number, word: Uint8Array) {
    if (lcb <= 0 || fc + lcb > table.length) throw damaged();
    const view = new DataView(table.buffer, table.byteOffset + fc, lcb);
    // The Clx is an array of Prcs followed by a Pcdt; every Prc starts with 0x01 and the Pcdt
    // with 0x02 (2.9.38), so the Pcdt is found by walking past the Prcs.
    let at = 0;
    while (at < lcb && view.getUint8(at) === 0x01) {
      if (at + 3 > lcb) throw damaged();
      const cb = view.getInt16(at + 1, true);
      if (cb < 0 || at + 3 + cb > lcb) throw damaged();
      at += 3 + cb;
    }
    if (at + 5 > lcb || view.getUint8(at) !== 0x02) throw damaged();
    const size = view.getUint32(at + 1, true);
    at += 5;
    if (size < 12 || at + size > lcb) throw damaged();
    // A PlcPcd: (n + 1) CPs of 4 bytes and n Pcds of 8 bytes, so its size is 4 + 12n.
    const count = (size - 4) / 12;
    if (!Number.isInteger(count) || count < 1) throw damaged();
    const cps: number[] = [];
    for (let k = 0; k <= count; k++) cps.push(view.getInt32(at + 4 * k, true));
    const pieces: Piece[] = [];
    for (let k = 0; k < count; k++) {
      const pcd = at + 4 * (count + 1) + 8 * k;
      const fcCompressed = view.getUint32(pcd + 2, true);
      const compressed = (fcCompressed & 0x40000000) !== 0;
      const raw = fcCompressed & 0x3fffffff;
      const offset = compressed ? raw / 2 : raw;
      if (cps[k]! < 0 || cps[k + 1]! < cps[k]!) throw damaged();
      pieces.push({ cpFirst: cps[k]!, cpLim: cps[k + 1]!, offset, compressed });
    }
    for (const piece of pieces) {
      const bytes = (piece.cpLim - piece.cpFirst) * (piece.compressed ? 1 : 2);
      if (piece.offset + bytes > word.length) throw damaged();
    }
    this.pieces = pieces;
    this.last = cps[count]!;
  }

  /** The index of the piece that holds `cp` (2.4.1 step 3: the largest i with aCP[i] <= cp). */
  private pieceOf(cp: number): Piece | undefined {
    let low = 0;
    let high = this.pieces.length - 1;
    let found = -1;
    while (low <= high) {
      const middle = (low + high) >>> 1;
      if (this.pieces[middle]!.cpFirst <= cp) { found = middle; low = middle + 1; } else high = middle - 1;
    }
    return found < 0 ? undefined : this.pieces[found];
  }

  /** The offset in the WordDocument stream of the character at `cp`, or undefined outside the text. */
  offsetOf(cp: number): number | undefined {
    const piece = this.pieceOf(cp);
    if (!piece || cp >= piece.cpLim) return undefined;
    return piece.offset + (cp - piece.cpFirst) * (piece.compressed ? 1 : 2);
  }

  /** The character at `cp` and the offset of its bytes in the stream, or undefined outside the text. */
  at(cp: number, word: Uint8Array): { readonly code: number; readonly offset: number } | undefined {
    const piece = this.pieceOf(cp);
    if (!piece || cp >= piece.cpLim) return undefined;
    const offset = piece.offset + (cp - piece.cpFirst) * (piece.compressed ? 1 : 2);
    if (piece.compressed) {
      const byte = word[offset]!;
      return { code: COMPRESSED_MAP[byte] ?? byte, offset };
    }
    if (offset + 2 > word.length) return undefined;
    return { code: word[offset]! | (word[offset + 1]! << 8), offset };
  }

  /** The character at `cp`, or -1 outside the text. */
  charAt(cp: number, word: Uint8Array): number {
    const piece = this.pieceOf(cp);
    if (!piece || cp >= piece.cpLim) return -1;
    const at = piece.offset + (cp - piece.cpFirst) * (piece.compressed ? 1 : 2);
    if (piece.compressed) {
      const byte = word[at]!;
      return COMPRESSED_MAP[byte] ?? byte;
    }
    if (at + 2 > word.length) return -1;
    return word[at]! | (word[at + 1]! << 8);
  }

  /**
   * The text from `from` to `to` as one string. The characters come straight from the pieces, so
   * a document that is stored in many pieces is read exactly as one that is stored in one.
   */
  text(from: number, to: number, word: Uint8Array): string {
    let out = '';
    for (const piece of this.pieces) {
      const start = Math.max(from, piece.cpFirst);
      const end = Math.min(to, piece.cpLim);
      if (start >= end) continue;
      if (piece.compressed) {
        for (let cp = start; cp < end; cp++) {
          const byte = word[piece.offset + (cp - piece.cpFirst)]!;
          out += String.fromCharCode(COMPRESSED_MAP[byte] ?? byte);
        }
      } else {
        for (let cp = start; cp < end; cp++) {
          const at = piece.offset + (cp - piece.cpFirst) * 2;
          out += String.fromCharCode(word[at]! | (word[at + 1]! << 8));
        }
      }
    }
    return out;
  }

  /** Every piece, in order, for the tests and for the walker's own use. */
  get all(): readonly Piece[] { return this.pieces; }
}
