// Test helpers: build RTF files (and broken ones) by hand. Used by tests only.
//
// The bytes are written one byte per character of the source (the RTF format's own rule), so a
// test can write `\'e9` as the two characters it is, or a byte of its own. The plan's own probe
// files (docs/STAGE13_PLAN.md appendix A.1, A.6 and A.13) are rebuilt here byte for byte.

export interface RtfParts {
  /** The control words that follow `\rtf1`: the code page and the default font. */
  readonly head?: string;
  /** The declarations: the font table, the colour table, the stylesheet and the list tables. */
  readonly declarations?: string;
  /** The body of the document: paragraphs, tables, pictures, headers and footers. */
  readonly body?: string;
  /** A whole file, when a test writes one itself (a string, or the bytes themselves). */
  readonly source?: string | Uint8Array;
  /** The line ending the lines are joined with; the default is CR LF. */
  readonly newline?: string;
}

/** One byte per character: the RTF format's own encoding of its source. */
export function latin1Bytes(source: string): Uint8Array {
  const out = new Uint8Array(source.length);
  for (let i = 0; i < source.length; i++) out[i] = source.charCodeAt(i) & 0xff;
  return out;
}

/** The declarations every test file starts with, unless it writes its own. */
export const DEFAULT_DECLARATIONS = [
  '{\\fonttbl{\\f0\\fnil\\fcharset0 Arial;}{\\f1\\fnil\\fcharset0 Times New Roman;}}',
  '{\\colortbl ;\\red0\\green0\\blue0;\\red255\\green0\\blue0;}',
  '{\\stylesheet{\\s0\\ql Normal;}{\\s1\\qc\\b\\fs32 Heading 1;}}',
].join('\r\n');

const DEFAULT_BODY = '\\pard\\plain Hello\\par';

/** A small, valid RTF file. */
export function buildRtf(parts: RtfParts = {}): Uint8Array {
  if (parts.source !== undefined) {
    return typeof parts.source === 'string' ? latin1Bytes(parts.source) : parts.source;
  }
  const lines = [
    `{\\rtf1${parts.head ?? '\\ansi\\ansicpg1252\\deff0'}`,
    parts.declarations ?? DEFAULT_DECLARATIONS,
    parts.body ?? DEFAULT_BODY,
    '}',
  ];
  return latin1Bytes(lines.join(parts.newline ?? '\r\n'));
}

/** The 1 x 1 PNG the plan's probes carry (69 bytes), as the hex an RTF writes. */
export const PROBE_PNG_HEX = '89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de'
  + '0000000c49444154789c63f8cfc0000003010100c9fe92ef0000000049454e44ae426082';

/**
 * The plan's own probe file, `probe.rtf` (docs/STAGE13_PLAN.md appendix A.1), rebuilt byte for
 * byte: a heading, a paragraph with bold and italic runs, an old bullet, a table of two cells, a
 * PNG picture, an `\object` with `\objdata`, a HYPERLINK field and an ignorable destination.
 */
export function probeRtf(): Uint8Array {
  const lines = [
    '{\\rtf1\\ansi\\ansicpg1252\\deff0\\nouicompat',
    '{\\fonttbl{\\f0\\fnil\\fcharset0 Arial;}{\\f1\\fnil\\fcharset0 Times New Roman;}}',
    '{\\colortbl ;\\red0\\green0\\blue0;\\red255\\green0\\blue0;}',
    '{\\info{\\title Probe}{\\author DiffDoc}{\\subject Probe subject}}',
    '\\paperw11906\\paperh16838\\margl1440\\margr1440\\margt1440\\margb1440',
    '{\\header \\pard\\plain Header text\\par}',
    '{\\footer \\pard\\plain Footer text\\par}',
    '{\\stylesheet{\\s0 Normal;}{\\s1\\qc\\b\\fs32 Heading 1;}}',
    '\\pard\\plain\\s1\\b\\fs32 Heading one\\par',
    '\\pard\\plain Hello \\b bold\\b0  and \\i italic\\i0  words.\\par',
    '\\pard\\plain{\\pntext\\bullet}List item one\\par',
    '\\pard\\plain\\trowd\\trgaph108\\cellx2000\\cellx4000\\intbl Cell one\\cell Cell two\\cell\\row',
    `\\pard\\plain{\\pict\\pngblip\\picw100\\pich100\\picwgoal1000\\pichgoal1000 ${PROBE_PNG_HEX}}\\par`,
    '\\pard\\plain{\\object\\objemb{\\*\\objdata 0102030405}}{\\*\\objclass Word.Document.8}{\\*\\objname evil}{\\*\\result Nothing}\\par',
    '\\pard\\plain{\\field{\\*\\fldinst { HYPERLINK "http://example.com/" }}{\\fldrslt {link text}}}\\par',
    '\\pard\\plain{\\*\\generator probe 1.0;}\\par',
    '}',
    '',
  ];
  return latin1Bytes(lines.join('\r\n'));
}

/** The plan's hostile file `deep.rtf`: `depth` groups nested inside one another (appendix A.13). */
export function deepRtf(depth: number): Uint8Array {
  return latin1Bytes(`{\\rtf1${'{\\a'.repeat(depth)}text${'}'.repeat(depth)}}`);
}

/** The plan's `bin.rtf`: a picture written as `\binN` raw bytes, NUL bytes included (appendix A.6). */
export function binRtf(data: Uint8Array): Uint8Array {
  const head = latin1Bytes(`{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0\\fnil Arial;}}\\pard\\plain{\\pict\\pngblip\\bin${data.length} `);
  const tail = latin1Bytes('}\\par}');
  const out = new Uint8Array(head.length + data.length + tail.length);
  out.set(head, 0);
  out.set(data, head.length);
  out.set(tail, head.length + data.length);
  return out;
}
