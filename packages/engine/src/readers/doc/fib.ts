// The File Information Block of a Word 97-2003 file ([MS-DOC] 2.5).
//
// Read from the start of the `WordDocument` stream ([MS-DOC] 2.1.1):
// - FibBase (2.5.2): `wIdent` (0xA5EC), `nFib`, and the flags at offset 0x0A, of which
//   `fEncrypted` (bit 8) and `fWhichTblStm` (bit 9) are read;
// - FibRgLw97 (2.5.4): the character counts of the main document and of every subdocument
//   (`ccpText`, `ccpFtn`, `ccpHdd`, `ccpAtn`, `ccpEdn`, `ccpTxbx`, `ccpHdrTxbx`);
// - FibRgFcLcb97 (2.5.6): the offset and size in the Table stream of every structure this reader
//   reads. The offsets are the same in every later FibRgFcLcb, which extends this one
//   ([MS-DOC] 2.4.1: "All versions of the FIB contain exactly one FibRgFcLcb97").
//
// The counts `csw`, `cslw` and `cbRgFcLcb` say where each part starts, so the FIB is walked by
// its own counts and not by fixed offsets.

import { ReadRefusal, damaged } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';

/** The first two bytes of a `WordDocument` stream: FibBase.wIdent ([MS-DOC] 2.5.2). */
export const WORD_MAGIC = 0xa5ec;

/** FibBase.fEncrypted: bit 8 of the flags at offset 0x0A ([MS-DOC] 2.5.2, 2.2.6). */
const FLAG_ENCRYPTED = 0x0100;
/** FibBase.fWhichTblStm: bit 9 of the flags at offset 0x0A; 1 means `1Table`, 0 means `0Table`. */
const FLAG_TABLE_1 = 0x0200;

/**
 * The indexes of the FibRgFcLcb97 members this reader reads, counted in the structure's own
 * 8-byte (fc, lcb) pairs ([MS-DOC] 2.5.6): fcStshf is the third field of the structure and so
 * the second pair, fcPlcfHdd the eleventh, fcPlcfBteChpx the twelfth, fcPlcfBtePapx the
 * thirteenth, fcSttbfFfn the fifteenth, fcDop the thirty-first and fcClx the thirty-third.
 */
const FC = {
  stshf: 1, plcfSed: 6, plcfHdd: 11, plcfBteChpx: 12, plcfBtePapx: 13, sttbfFfn: 15, dop: 31, clx: 33,
} as const;

export interface FibRange { readonly fc: number; readonly lcb: number }

export interface Fib {
  readonly nFib: number;
  /** The name of the table stream the FIB points at: `1Table` or `0Table`. */
  readonly tableStream: string;
  /** FibRgLw97.cbMac: the bytes of the WordDocument stream that mean anything. */
  readonly cbMac: number;
  readonly ccpText: number;
  readonly ccpFtn: number;
  readonly ccpHdd: number;
  readonly ccpAtn: number;
  readonly ccpEdn: number;
  readonly ccpTxbx: number;
  readonly ccpHdrTxbx: number;
  readonly stshf: FibRange;
  readonly plcfSed: FibRange;
  readonly plcfHdd: FibRange;
  readonly plcfBteChpx: FibRange;
  readonly plcfBtePapx: FibRange;
  readonly sttbfFfn: FibRange;
  readonly dop: FibRange;
  readonly clx: FibRange;
}

/**
 * Read the FIB at the start of the `WordDocument` stream.
 *
 * A password-protected file is refused here, before a single character of its text is read:
 * FibBase.fEncrypted says the file is encrypted or obfuscated ([MS-DOC] 2.5.2 and 2.2.6), and
 * DiffDoc never decrypts. The message is the engine's existing Word one; the wording that names
 * the format is the owner's to approve (the plan's 13.11, Part F).
 */
export function readFib(word: Uint8Array): Fib {
  const view = new DataView(word.buffer, word.byteOffset, word.byteLength);
  const u16 = (at: number) => (at + 2 <= word.length ? view.getUint16(at, true) : undefined);
  const u32 = (at: number) => (at + 4 <= word.length ? view.getUint32(at, true) : undefined);
  const i32 = (at: number) => (at + 4 <= word.length ? view.getInt32(at, true) : undefined);

  if (u16(0) !== WORD_MAGIC) throw damaged();
  const flags = u16(0x0a);
  if (flags === undefined) throw damaged();
  // Before anything else: a password-protected file is refused before one character of its text
  // is read, and before any other structure of the file is looked at.
  if (flags & FLAG_ENCRYPTED) throw new ReadRefusal(MESSAGES.passwordProtectedWord);
  const nFib = u16(0x02) ?? 0;
  if (nFib < 0x00c1) throw damaged();

  // The FIB is walked by its own counts (2.5.1): csw, then fibRgW, then cslw, then fibRgLw,
  // then cbRgFcLcb, then fibRgFcLcbBlob.
  const csw = u16(0x20);
  if (csw !== 0x000e) throw damaged();
  const cslwAt = 0x22 + 2 * csw;
  const cslw = u16(cslwAt);
  if (cslw === undefined || cslw < 0x0016) throw damaged();
  const lw = cslwAt + 2;
  const fcLcbAt = lw + 4 * cslw;
  const cbRgFcLcb = u16(fcLcbAt);
  if (cbRgFcLcb === undefined) throw damaged();
  const rgFcLcb = fcLcbAt + 2;
  if (rgFcLcb + 8 * cbRgFcLcb > word.length) throw damaged();

  const count = (at: number): number => {
    const value = i32(lw + 4 * at);
    // A negative or absurd count would make every later offset meaningless.
    if (value === undefined || value < 0 || value > word.length) throw damaged();
    return value;
  };
  const range = (index: number): FibRange => {
    if (index + 1 >= cbRgFcLcb) throw damaged();
    return { fc: u32(rgFcLcb + 8 * index) ?? 0, lcb: u32(rgFcLcb + 8 * index + 4) ?? 0 };
  };

  return {
    nFib,
    tableStream: flags & FLAG_TABLE_1 ? '1Table' : '0Table',
    cbMac: count(0),
    ccpText: count(3),
    ccpFtn: count(4),
    ccpHdd: count(5),
    ccpAtn: count(7),
    ccpEdn: count(8),
    ccpTxbx: count(9),
    ccpHdrTxbx: count(10),
    stshf: range(FC.stshf),
    plcfSed: range(FC.plcfSed),
    plcfHdd: range(FC.plcfHdd),
    plcfBteChpx: range(FC.plcfBteChpx),
    plcfBtePapx: range(FC.plcfBtePapx),
    sttbfFfn: range(FC.sttbfFfn),
    dop: range(FC.dop),
    clx: range(FC.clx),
  };
}
