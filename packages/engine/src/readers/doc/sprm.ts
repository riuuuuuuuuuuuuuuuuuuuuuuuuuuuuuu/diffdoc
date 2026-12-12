// The Single Property Modifiers of a Word 97-2003 file ([MS-DOC] 2.2.5.1 Sprm, 2.2.5.2 Prl and
// 2.6 Single Property Modifiers).
//
// A Sprm is a 16-bit value read little-endian: `ispmd` (bits 0 to 8), `fSpec` (bit 9), `sgc`
// (bits 10 to 12) and `spra` (bits 13 to 15). `spra` says how long the operand that follows is,
// which is all a reader needs to walk a grpprl past the properties it does not use.
//
// Every value below is the sprm code from the tables of [MS-DOC] 2.6.

/** The sprms this reader applies, by the name [MS-DOC] 2.6 gives them. */
export const SPRM = {
  // Character properties (sgc 2), [MS-DOC] 2.6.1.
  cFRMarkDel: 0x0800, cFBold: 0x0835, cFItalic: 0x0836, cKul: 0x2a3e, cIco: 0x2a42, cHps: 0x4a43,
  cRgFtc0: 0x4a4f, cFSpec: 0x0855, cFData: 0x0806, cPicLocation: 0x6a03, cIstd: 0x4a30, cCv: 0x6870,
  // Paragraph properties (sgc 1), [MS-DOC] 2.6.2.
  pIstd: 0x4600, pFPageBreakBefore: 0x2407, pIlvl: 0x260a, pIlfo: 0x460b, pFInTable: 0x2416,
  pFTtp: 0x2417, pOutLvl: 0x2640, pItap: 0x6649, pDtap: 0x664a, pFInnerTableCell: 0x244b,
  pFInnerTtp: 0x244c,
  // Section properties (sgc 4), [MS-DOC] 2.6.4.
  sBkc: 0x3009, sFTitlePage: 0x300a, sBOrientation: 0x301d, sXaPage: 0xb01f, sYaPage: 0xb020,
  sDxaLeft: 0xb021, sDxaRight: 0xb022, sDyaTop: 0x9023, sDyaBottom: 0x9024,
} as const;

/** One Prl: the sprm and its operand, as raw bytes ([MS-DOC] 2.2.5.2). */
export interface Prl {
  readonly sprm: number;
  readonly operand: Uint8Array;
  /** The offset in the grpprl the Prl started at. */
  readonly at: number;
}

/** The operand sizes `spra` fixes ([MS-DOC] 2.2.5.1): 1, 1, 2, 4, 2, 2, variable and 3 bytes. */
const FIXED_SIZE: Readonly<Record<number, number>> = { 0: 1, 1: 1, 2: 2, 3: 4, 4: 2, 5: 2, 7: 3 };

/** sprmTDefTable (0xD608) and sprmPChgTabs (0xC615) size their own operand ([MS-DOC] 2.6). */
const T_DEF_TABLE = 0xd608;
const P_CHG_TABS = 0xc615;

/**
 * The size of a Prl whose sprm is `sprm`, at offset `at` of `bytes`, or undefined when the Prl
 * runs past the end of the bytes. A sprm with `spra` 6 has a variable operand: the first byte
 * says how long the rest is, except for the two sprms that size it themselves.
 */
function prlSize(sprm: number, at: number, bytes: Uint8Array): number | undefined {
  const spra = (sprm >> 13) & 0x7;
  const fixed = FIXED_SIZE[spra];
  if (fixed !== undefined) return at + 2 + fixed <= bytes.length ? 2 + fixed : undefined;
  if (at + 3 > bytes.length) return undefined;
  if (sprm === T_DEF_TABLE) {
    // TDefTableOperand.cb (2 bytes) is the size of the rest of the operand, incremented by 1.
    const cb = bytes[at + 2]! | (bytes[at + 3]! << 8);
    return at + 2 + cb + 1 <= bytes.length ? 2 + cb + 1 : undefined;
  }
  const cb = bytes[at + 2]!;
  // sprmPChgTabs with a cb of 255 needs a formula of its own; the walk stops there rather than guess.
  if (sprm === P_CHG_TABS && cb === 255) return undefined;
  return at + 3 + cb <= bytes.length ? 3 + cb : undefined;
}

/**
 * Every Prl of a grpprl, in order. The walk stops at the first Prl it cannot size, so a
 * truncated or hostile grpprl can never make it read past its bytes.
 */
export function readGrpprl(bytes: Uint8Array): Prl[] {
  const out: Prl[] = [];
  let at = 0;
  while (at + 2 <= bytes.length) {
    const sprm = bytes[at]! | (bytes[at + 1]! << 8);
    const size = prlSize(sprm, at, bytes);
    if (size === undefined) break;
    out.push({ sprm, operand: bytes.subarray(at + 2, at + size), at });
    at += size;
  }
  return out;
}

/** A 1-byte operand as an unsigned integer, or undefined when the operand is not 1 byte long. */
export const operand8 = (prl: Prl): number | undefined => (prl.operand.length === 1 ? prl.operand[0]! : undefined);

/** A 2-byte operand as an unsigned integer, or undefined when the operand is not 2 bytes long. */
export const operand16 = (prl: Prl): number | undefined =>
  (prl.operand.length === 2 ? prl.operand[0]! | (prl.operand[1]! << 8) : undefined);

/** A 2-byte operand as a signed integer ([MS-DOC] 2.2.5.1: the operands of sgc 1 and 4 sprms are signed). */
export const operand16Signed = (prl: Prl): number | undefined => {
  const value = operand16(prl);
  return value === undefined ? undefined : value > 0x7fff ? value - 0x10000 : value;
};

/** A 4-byte operand as an unsigned integer, or undefined when the operand is not 4 bytes long. */
export const operand32 = (prl: Prl): number | undefined =>
  (prl.operand.length === 4 ? (prl.operand[0]! | (prl.operand[1]! << 8) | (prl.operand[2]! << 16) | (prl.operand[3]! << 24)) >>> 0 : undefined);

/** The last Prl of `prls` with this sprm: the last one applied is the one that counts (2.2.5). */
export function lastPrl(prls: readonly Prl[], sprm: number): Prl | undefined {
  for (let at = prls.length - 1; at >= 0; at--) if (prls[at]!.sprm === sprm) return prls[at];
  return undefined;
}
