// The BIFF8 records the XLS reader knows by name ([MS-XLS] 2.4), and the little-endian reads they
// share (Stage 14 Part E; docs/STAGE14_PLAN.md section 6.3 and Part E).
//
// A BIFF stream is a run of records: a 2-byte id, a 2-byte length, and that many bytes of data.
// The reader walks the records of the `Workbook` stream and skips any record it does not know by
// its length. The ids below are the ones the reader acts on; the rest (a row's height, a column's
// width, a drawing, a note) are skipped. The defined names (NAME), the links to this workbook, to
// an add-in and to other workbooks (SUPBOOK, EXTERNNAME, EXTERNSHEET), and the masters of a cell's
// formula (SHRFMLA, ARRAY, TABLE) are read for the text of the formulas (14.63, formula.ts).

export const RECORD = {
  FORMULA: 0x0006,
  EOF: 0x000a,
  EXTERNSHEET: 0x0017,
  NAME: 0x0018,
  DATEMODE: 0x0022,
  EXTERNNAME: 0x0023,
  FILEPASS: 0x002f,
  FONT: 0x0031,
  CONTINUE: 0x003c,
  BOUNDSHEET: 0x0085,
  PALETTE: 0x0092,
  MULRK: 0x00bd,
  MULBLANK: 0x00be,
  RSTRING: 0x00d6,
  XF: 0x00e0,
  MERGEDCELLS: 0x00e5,
  SST: 0x00fc,
  LABELSST: 0x00fd,
  SUPBOOK: 0x01ae,
  BLANK: 0x0201,
  NUMBER: 0x0203,
  LABEL: 0x0204,
  BOOLERR: 0x0205,
  STRING: 0x0207,
  ARRAY: 0x0221,
  TABLE: 0x0236,
  RK: 0x027e,
  FORMAT: 0x041e,
  SHRFMLA: 0x04bc,
  BOF: 0x0809,
} as const;

/** The substream a BOF record opens ([MS-XLS] 2.4.21, dt). */
export const SUBSTREAM = {
  /** The workbook globals: the sheets, the shared strings and the style tables. */
  GLOBALS: 0x0005,
  /** A worksheet or a dialog sheet. */
  WORKSHEET: 0x0010,
  /** A chart sheet. */
  CHART: 0x0020,
  /** An Excel 4.0 macro sheet. */
  MACRO: 0x0040,
} as const;

/** The version a BOF record names ([MS-XLS] 2.4.21, vers): 0x0600 is BIFF8, 0x0500 is BIFF5. */
export const BIFF8 = 0x0600;

/** The most columns a BIFF8 sheet has (A to IV); a cell's column is counted from 0. */
export const LAST_COLUMN = 255;

/** The workbook stream, read as little-endian numbers. */
export class Stream {
  readonly bytes: Uint8Array;
  private readonly view: DataView;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get length(): number {
    return this.bytes.length;
  }

  u8(at: number): number {
    return this.bytes[at]!;
  }

  u16(at: number): number {
    return this.bytes[at]! | (this.bytes[at + 1]! << 8);
  }

  u32(at: number): number {
    return (this.bytes[at]! | (this.bytes[at + 1]! << 8) | (this.bytes[at + 2]! << 16) | (this.bytes[at + 3]! << 24)) >>> 0;
  }

  /** An IEEE 754 double, as the file stores it. */
  f64(at: number): number {
    return this.view.getFloat64(at, true);
  }

  /** The 32 bits of a double's high word, as an unsigned integer. */
  u32High(at: number): number {
    return this.view.getUint32(at + 4, true);
  }
}
