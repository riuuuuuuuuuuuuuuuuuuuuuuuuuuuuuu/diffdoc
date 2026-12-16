// The front desk (ROADMAP desk 1): checks the real type of both files (IN-3),
// their sizes (IN-5, SPEC section 7) and whether they can be paired (IN-4,
// locked decision 6). Page and megapixel limits need the file opened, so the
// readers check those in their own stages.

import { LIMITS } from '../model/limits.ts';
import { MESSAGES, type RefusalMessage } from '../model/messages.ts';
import { NEW_FORMAT_ENDINGS, NOT_READABLE_YET, type FileFormat, type SpreadsheetFormat } from '../model/file.ts';
import type { Refusal } from '../model/result.ts';
import { HEAD_BYTES, detectFormat, extensionOf, isRtfOverNestingLimit, isZip, looksBinary, type Detection } from './detect.ts';
import { entryForFile, FORMAT_OF_READER, isPlainTxt, pairReader, type CodeFormat } from './codeFormats.ts';
import { hasEncryptedPackage, inspectContainer, isCompoundFile } from './cfb.ts';
import { SPREADSHEET_FORMATS_WITHOUT_READER, recogniseSpreadsheet } from './spreadsheets.ts';
import { ZIP_TAIL_BYTES, findCentralDirectory, isHybridPackage, isWordListing, readEntries, zipKind, zipNames } from './zip.ts';

export interface InputFile {
  readonly name: string;
  readonly bytes: Uint8Array;
}

export interface Accepted {
  readonly kind: 'accepted';
  readonly old: FileFormat;
  readonly new: FileFormat;
}

const RASTER: readonly FileFormat[] = ['png', 'jpg', 'webp'];

/**
 * The extensions a name may carry for each format.
 *
 * The code family has no endings of its own here: every ending it knows is in
 * `codeFormats.ts`, and the table holds each ending in exactly one place.
 *
 * Stage 13 Part B: the three new document formats are here, so a file whose real format is one
 * of them is never called misnamed. They are not in READABLE_ENDINGS until their readers exist.
 *
 * Stage 14 Part B: the five spreadsheet formats are here for the same reason. They are not in
 * READABLE_ENDINGS until their readers exist, so a name that claims one of them is answered
 * exactly as it was answered before this part.
 */
const EXTENSIONS: Record<FileFormat, readonly string[]> = {
  pdf: ['pdf'], docx: ['docx'], txt: ['txt'], md: ['md', 'markdown'],
  png: ['png'], jpg: ['jpg', 'jpeg'], webp: ['webp'], svg: ['svg'], code: [],
  odt: ['odt'], rtf: ['rtf'], doc: ['doc'],
  xlsx: ['xlsx'], xls: ['xls'], ods: ['ods'], csv: ['csv'], tsv: ['tsv'],
};

/**
 * The endings of the formats that have a reader: a name claiming one of them on bytes that are
 * not that format is a damaged file (SPEC "Stage 3 decisions" 27).
 *
 * Stage 13 Part F: ODT, RTF and DOC have readers now, so their endings are in this set, and a name
 * that claims one of them on bytes that are not that format is a damaged file like any other
 * (the owner's answer of 2026-12-13, 13.26).
 *
 * Stage 14 Part B: the five spreadsheet formats have no reader yet, so their endings are left out
 * and a name that claims one of them keeps the answer it had before this part ("DiffDoc doesn't
 * support .X files", the answer the answer key's `misnamed-19-doc-xls` holds).
 */
const READABLE_ENDINGS: readonly string[] = Object.entries(EXTENSIONS)
  .filter(([format]) => !NOT_READABLE_YET.includes(format as FileFormat)
    && !SPREADSHEET_FORMATS_WITHOUT_READER.includes(format as SpreadsheetFormat))
  .flatMap(([, endings]) => endings);

/**
 * Locked decision 6, and the owner's answer of 2026-12-08 to 13.1: the same format only, decided
 * by the real formats the bytes gave. This is the one function that decides whether two files can
 * be compared; the Text & Code family's own rule (any two of its files, decision 12.1) is applied
 * before it, in `checkFiles`. ODT, RTF and DOC pair with themselves and with nothing else.
 *
 * Stage 14 Part B, the owner's answer of 2026-12-16 to 14.11: the five spreadsheet formats follow
 * the same rule, each with its own: XLSX with XLSX, XLS with XLS, ODS with ODS, CSV with CSV and
 * TSV with TSV, so a CSV and a TSV of the same table are not compared with each other.
 */
export function canPair(a: FileFormat, b: FileFormat): boolean {
  if (RASTER.includes(a) && RASTER.includes(b)) return true;
  return a === b;
}

/**
 * The limit of one file, read from LIMITS.
 *
 * Stage 12 Part H, the owner's answer of 2026-11-30, 12.18: **only a plain TXT file** is
 * compared up to LIMITS.textBytes (2 MB). Every other file of the Text & Code family is held
 * to LIMITS.codeBytes (1 MB): the other endings the TXT reader reads (.text, .rst, .adoc,
 * .asciidoc, .org, .tex, .bib, .mdx), the whole names (.cursorrules and CMakeLists.txt, which
 * is a project file that ends in .txt), the code files and the Markdown files. The reader does
 * not change: a .rst file is still read by the TXT reader.
 */
function formatLimit(format: FileFormat, name: string): number {
  if (format === 'txt') return isPlainTxt(name, extensionOf(name)) ? LIMITS.textBytes : LIMITS.codeBytes;
  // The code family (the line reader) has its own limit, 1 MB (Stage 12 Part E4, the owner's
  // answer of 2026-11-27, decision 12.15). It is the same number as the Markdown limit, and
  // the same byte rule (MB means 1,000,000 bytes).
  if (format === 'code') return LIMITS.codeBytes;
  // Markdown has its own limit, smaller than the text one (SPEC Stage 10 decision 188).
  if (format === 'md') return LIMITS.mdBytes;
  if (format === 'svg') return LIMITS.svgBytes;
  return LIMITS.anyFileBytes;
}

/**
 * Why a file of no supported type is refused (SPEC "Stage 3 decisions" 27). A
 * name that claims one of the eight formats on bytes that are not that format
 * is a damaged file. A name with no extension never gets a dot before it.
 *
 * One exception comes first (Stage 4 decision 47): a .docx that is a Compound
 * File container holding an EncryptedPackage stream is a password-protected
 * Word file. `whole` must then be the whole file; without it, or for a
 * container without that stream (an old .doc renamed), the usual rules apply.
 *
 * Stage 12 Part D: a name of the Text & Code family whose bytes are not text is a
 * damaged file as well (the rule of probe 8b), and now for the class (3) files
 * too: a binary .py file is damaged (probe 8), not "unsupported". Stage 13 Parts
 * F and G, round 4 (the owner's answer of 2026-12-13, 13.31): bytes that start
 * with the zip signature and hold no NUL byte in the first 8,192 bytes are not
 * text either, and are damaged as well. That is the one path the search of round
 * 3 found where such a file was answered "DiffDoc doesn't support .X files".
 *
 * Stage 13 Part F, the owner's answer of 2026-12-12, 13.24 ("Misnamed files: keep today's answer.
 * The ending decides, as now (the round-2 rule)"): a file whose bytes are ODT, RTF or DOC is read
 * only under that format's own ending, and under any other name it is refused here. The answer it
 * gets is the owner's answer of 2026-12-13, 13.26: a name that claims `.odt`, `.rtf` or `.doc` on
 * bytes that are not that format is a damaged file, the message a misnamed `.docx` already gets.
 * No name of the Text & Code family carries one of the three endings, so this rule never touches a
 * code file.
 *
 * One refusal under the three endings is not a file whose bytes are something else: an RTF whose
 * groups nest deeper than `LIMITS.rtfMaxDepth`. The detector refuses it before it can say "rtf",
 * so under `.rtf` it is answered here, by the owner's answer of 2026-12-13, 13.30: `MESSAGES.unsafe`,
 * what a too-deep SVG, JSON or XML file already gets and what the RTF reader itself says for the
 * same bytes. Under `.doc` or `.odt` the same bytes are something else, and stay damaged (13.26).
 */
function unsupported(name: string, whole?: Uint8Array, head?: Uint8Array): RefusalMessage {
  const extension = extensionOf(name);
  if (whole && extension === 'docx' && isCompoundFile(whole) && hasEncryptedPackage(whole)) return MESSAGES.passwordProtectedWord;
  // Stage 13 Part H round 2, the owner's answer of 2026-12-13, 13.33: a file named `.doc` whose
  // container's sector chain cycles, or whose directory holds more entries than
  // `LIMITS.cfbEntries`, is refused with `MESSAGES.unsafe`, what a too-deep RTF, SVG, JSON or XML
  // file already gets and what the DOC reader itself says for the same bytes. A container with no
  // `WordDocument` stream stays `MESSAGES.damaged`, and under any ending other than `.doc` these
  // files keep today's answer (13.24), which is why the check is made only under `.doc`.
  if (extension === 'doc' && whole && isCompoundFile(whole)) {
    const verdict = inspectContainer(whole);
    if (verdict.kind === 'unreadable' && (verdict.reason === 'entries' || verdict.reason === 'chain')) return MESSAGES.unsafe;
  }
  const entry = entryForFile(name, extension);
  // A file of the Text & Code family whose bytes are not text is damaged: a NUL byte in the first
  // 8,192 bytes (Stage 12 Part D), or bytes that start with the zip signature, which the front
  // desk takes for a zip (the owner's answer of 2026-12-13, 13.31).
  if (entry && head && (looksBinary(head) || isZip(head))) return MESSAGES.damaged;
  if (READABLE_ENDINGS.includes(extension)) {
    if (extension === 'rtf' && head && isRtfOverNestingLimit(head)) return MESSAGES.unsafe;
    return MESSAGES.damaged;
  }
  return extension ? MESSAGES.unsupportedFormat(extension) : MESSAGES.unsupportedKind;
}

type Started = { ok: true; detected: Detection } | { ok: false; refusal: Refusal };

/**
 * The checks one file's size and first bytes already decide (IN-3, IN-5).
 * `bytes` may be only the start of a file of `size` bytes.
 */
function checkStart(name: string, size: number, bytes: Uint8Array, side: 'old' | 'new'): Started {
  const refuse = (message: RefusalMessage): Started => ({ ok: false, refusal: { kind: 'refused', file: side, message } });
  // The size check needs no parsing, so it runs first.
  if (size > LIMITS.anyFileBytes) return refuse(MESSAGES.fileTooLarge(size, LIMITS.anyFileBytes));
  // Stage 13 Part F, the owner's answer of 2026-12-12, 13.25: a zip that is BOTH a Word file and an
  // ODT package is refused as unsafe, under EVERY name and ending. Its file list is at the end of
  // the zip, so this check needs the whole file; a longer file is decided in `readFile`, which
  // reads the list from the end.
  if (bytes.length === size && isZip(bytes)) {
    const names = zipNames(bytes);
    if (names && isHybridPackage(bytes, names)) return refuse(MESSAGES.unsafe);
  }
  const detected = detectFormat(bytes, name);
  if (detected.supported) {
    // Stage 13 Part F, the owner's answer of 2026-12-12, 13.24 ("the ending decides"): a file whose
    // bytes are ODT, RTF or DOC is read only under that format's own ending. Under any other name
    // it is refused here, and no limit of the format is applied to it (13.26: the message is the
    // damaged one, which `unsupported` gives for a name that claims one of the three endings).
    // (A zip or a container under a name outside the three endings never runs the new byte checks
    // at all, so its answer is untouched.)
    if (NEW_FORMAT_ENDINGS.includes(detected.format) && extensionOf(name) !== detected.format) {
      return refuse(unsupported(name, bytes.length === size ? bytes : undefined, bytes));
    }
    // Stage 13 Part H round 2, the owner's answer 13.26 read as it is written ("A file whose ending
    // is .odt, .rtf or .doc but whose bytes are something else ... is refused with the existing
    // MESSAGES.damaged"): a name that claims one of the three endings on bytes of ANY other format
    // is a damaged file. Before this, only bytes of one of the three under another of the three
    // were refused, so a Word file named `.odt`, a PDF named `.rtf` or a picture named `.doc` were
    // read as what their bytes are. The two refusals the owner gave come first and stay: the
    // hybrid zip (13.25, unsafe, refused above before any of this) and an RTF over the nesting
    // limit (13.30, unsafe, which is not "supported" and so is answered by `unsupported`); the
    // two hostile containers of 13.33 are answered there too.
    if (NEW_FORMAT_ENDINGS.includes(extensionOf(name)) && detected.format !== extensionOf(name)) {
      return refuse(unsupported(name, bytes.length === size ? bytes : undefined, bytes));
    }
    const limit = formatLimit(detected.format, name);
    if (size > limit) return refuse(MESSAGES.fileTooLarge(size, limit));
  } else if (recogniseSpreadsheet(bytes, name)) {
    // Stage 14 Part B: the engine recognises the five spreadsheet formats from their bytes, under
    // their own endings (`spreadsheets.ts`), and has no reader for them yet. A recognised
    // spreadsheet is refused exactly as it was refused before it was recognised, with the message
    // it gave then: no limit of a format without a reader is applied, and no answer changes. The
    // branch is where the parts that build the readers turn the five formats on (Parts C to F).
    return refuse(unsupported(name, bytes.length === size ? bytes : undefined, bytes));
  } else if (bytes.length < size && waitsForMore(name, bytes)) {
    // Decided by readFile, which reads what it needs.
  } else {
    return refuse(unsupported(name, bytes.length === size ? bytes : undefined, bytes));
  }
  return { ok: true, detected };
}

/**
 * Files the first bytes cannot decide: a zip, told apart from its end, and a
 * Compound File container named .docx, which may be a password-protected Word
 * file (decision 47). Stage 13 Part F: a Compound File container named .doc is
 * one too, because its directory can sit anywhere in the file, so it is read
 * whole and decided on its whole bytes.
 */
const waitsForMore = (name: string, head: Uint8Array) =>
  isZip(head) || (isCompoundFile(head) && (extensionOf(name) === 'docx' || extensionOf(name) === 'doc'));

type Checked = { ok: true; format: FileFormat; code?: CodeFormat } | { ok: false; refusal: Refusal };

function checkOne(file: InputFile, side: 'old' | 'new'): Checked {
  const start = checkStart(file.name, file.bytes.length, file.bytes, side);
  if (!start.ok) return start;
  // The whole file is here, so checkStart refused anything unsupported.
  if (!start.detected.supported) return { ok: false, refusal: { kind: 'refused', file: side, message: unsupported(file.name, file.bytes, file.bytes) } };
  const format = start.detected.format;
  // The entry of the Text & Code family counts only when the reader it names is the
  // reader the file was read by: a file whose bytes are a PDF is a PDF, whatever its
  // name says.
  const entry = entryForFile(file.name, extensionOf(file.name));
  const code = entry && FORMAT_OF_READER[entry.reader] === format ? entry : undefined;
  return { ok: true, format, ...(code ? { code } : {}) };
}

/** A file not read yet: a browser File, or anything shaped like one. */
export interface FileSource {
  readonly name: string;
  readonly size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface ReadFile {
  readonly kind: 'read';
  readonly file: InputFile;
}

const bytesOf = async (file: FileSource, start: number, end: number) =>
  new Uint8Array(await file.slice(start, end).arrayBuffer());

/**
 * Which package a zip is, from its file list at the end of the file: a Word file, an
 * OpenDocument Text file, the hybrid of both (13.25), or neither. The list sits at the end of the
 * zip, so only the end is read: first the last ZIP_TAIL_BYTES, then the list itself if the tail
 * did not reach all of it. The `mimetype` part that tells an ODF package apart is its first entry,
 * so it is read from the start of the file (`head`, already read). A name without one of the three
 * new endings keeps the old rule (Word or not Word) and never runs the ODT check; the hybrid is
 * refused under every name, so it is looked for first.
 */
async function zipKindOf(file: FileSource, head: Uint8Array): Promise<'docx' | 'odt' | 'hybrid' | undefined> {
  const tailStart = Math.max(0, file.size - ZIP_TAIL_BYTES);
  const tail = await bytesOf(file, tailStart, file.size);
  const directory = findCentralDirectory(tail, file.size);
  if (!directory) return undefined;
  const listing = directory.offset >= tailStart
    ? tail.subarray(directory.offset - tailStart, directory.offset - tailStart + directory.size)
    : await bytesOf(file, directory.offset, directory.offset + directory.size);
  const entries = readEntries(listing);
  if (!entries) return undefined;
  const names = entries.map((entry) => entry.name);
  if (isHybridPackage(head, names)) return 'hybrid';
  if (!NEW_FORMAT_ENDINGS.includes(extensionOf(file.name))) return isWordListing(names) ? 'docx' : undefined;
  return zipKind(head, names);
}

/**
 * Whether the package the file list names may be read under this name. A Word file is read under
 * any name, as it always was; an ODT package only under `.odt` (the ending decides, 13.24).
 *
 * Stage 13 Part H round 2 (13.26 read as it is written): a name that claims one of the three
 * endings reads only the package of that ending, so a Word package named `.odt`, `.rtf` or
 * `.doc` is refused here as damaged, as it already is when the whole file is in hand.
 */
const packageFits = (kind: 'docx' | 'odt' | 'hybrid' | undefined, name: string): boolean => {
  const extension = extensionOf(name);
  if (NEW_FORMAT_ENDINGS.includes(extension)) return kind === extension;
  return kind === 'docx';
};

/**
 * Reads one file, but only once it is known to be within its limits (IN-5,
 * SPEC "Stage 3 decisions" 25). The size comes from file.size, so a file over
 * 50 MB is refused before any of its bytes are read. The text and SVG limits
 * need the type, which needs only the first HEAD_BYTES, so a file over those
 * is refused before the rest is read. A zip that is not a Word file is refused
 * from the file list at its end. A refused file is never loaded.
 */
export async function readFile(file: FileSource, side: 'old' | 'new'): Promise<ReadFile | Refusal> {
  if (file.size > LIMITS.anyFileBytes) {
    return { kind: 'refused', file: side, message: MESSAGES.fileTooLarge(file.size, LIMITS.anyFileBytes) };
  }
  const head = await bytesOf(file, 0, HEAD_BYTES);
  const start = checkStart(file.name, file.size, head, side);
  if (!start.ok) return start.refusal;
  // Only a file longer than its head that waitsForMore gets here unrecognised (checkStart).
  if (!start.detected.supported && isZip(head)) {
    // An OpenDocument Text file is read under its own ending (Stage 13 Part F); the hybrid of a
    // Word file and an ODT package is refused as unsafe under every name (13.25); anything else
    // is refused as it is today: the message is the one `unsupported` gives for a zip that is not
    // a Word file.
    const kind = await zipKindOf(file, head);
    if (kind === 'hybrid') return { kind: 'refused', file: side, message: MESSAGES.unsafe };
    if (!packageFits(kind, file.name)) {
      return { kind: 'refused', file: side, message: unsupported(file.name, undefined, head) };
    }
  } else if (!start.detected.supported) {
    // A Compound File named .docx (a password-protected Word file) or .doc (a Word 97-2003 file):
    // its directory can sit anywhere, so it is read whole (50 MB at most) and decided on its
    // whole bytes, by the same checks every other file goes through.
    const whole = new Uint8Array(await file.arrayBuffer());
    const again = checkOne({ name: file.name, bytes: whole }, side);
    if (!again.ok) return again.refusal;
  }
  return { kind: 'read', file: { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } };
}

/**
 * A pair the line reader reads is compared up to LIMITS.codeBytes on both sides (Stage 12 Part
 * E4, decision 12.15). The refusal names the file that is over the limit, and its wording is the
 * one every other size refusal uses (MESSAGES.fileTooLarge), with the number read from LIMITS.
 */
function pairTooBig(oldBytes: number, newBytes: number): Refusal | undefined {
  if (oldBytes > LIMITS.codeBytes) {
    return { kind: 'refused', file: 'old', message: MESSAGES.fileTooLarge(oldBytes, LIMITS.codeBytes) };
  }
  if (newBytes > LIMITS.codeBytes) {
    return { kind: 'refused', file: 'new', message: MESSAGES.fileTooLarge(newBytes, LIMITS.codeBytes) };
  }
  return undefined;
}

/**
 * Whether both files of a pair are plain TXT files (Stage 12 Part H, the owner's answer of
 * 2026-11-30, 12.18, and the owner's answer of 2026-12-02, 12.35). Only such a pair is compared
 * up to LIMITS.textBytes (2 MB); every
 * other text or code pair is held to LIMITS.codeBytes (1 MB) on both sides.
 */
function bothPlainTxt(a: InputFile, b: InputFile): boolean {
  return isPlainTxt(a.name, extensionOf(a.name)) && isPlainTxt(b.name, extensionOf(b.name));
}

/** Run every check that can be made before reading the files. */
export function checkFiles(oldFile: InputFile, newFile: InputFile): Accepted | Refusal {
  const o = checkOne(oldFile, 'old');
  if (!o.ok) return o.refusal;
  const n = checkOne(newFile, 'new');
  if (!n.ok) return n.refusal;
  // Stage 12 Part C: the pairing rule of the owner's answer of 2026-11-24, question
  // 12.1 (the plan's section 5). When both files use the same reader, that reader is
  // used; when they would use different readers, both are read by the line reader.
  if (o.code && n.code) {
    // Stage 12 Part D: the line reader exists, so the pair is read instead of refused.
    const reader = pairReader(o.code.reader, n.code.reader);
    // Stage 12 Part H, the owner's answer of 2026-11-30, 12.18: only two plain TXT files are
    // compared up to LIMITS.textBytes (2 MB). Every other text or code pair is held to
    // LIMITS.codeBytes (1 MB) on BOTH sides, whatever the two files' own endings are: a .txt of
    // 2 MB is refused against a .md, a .rst or a .py, even though a .txt of 2 MB against a .txt
    // is compared. The refusal names the file that is over the limit.
    if (!bothPlainTxt(oldFile, newFile)) {
      const tooBig = pairTooBig(oldFile.bytes.length, newFile.bytes.length);
      if (tooBig) return tooBig;
    }
    const format = FORMAT_OF_READER[reader];
    return { kind: 'accepted', old: format, new: format };
  }
  if (!canPair(o.format, n.format)) {
    // Blame the file whose contents do not match its name, if only one does not.
    const misnamed = (file: InputFile, format: FileFormat, code?: CodeFormat) =>
      code ? false : !EXTENSIONS[format].includes(extensionOf(file.name));
    const oldBad = misnamed(oldFile, o.format, o.code);
    const newBad = misnamed(newFile, n.format, n.code);
    const file = oldBad === newBad ? 'both' : oldBad ? 'old' : 'new';
    return { kind: 'refused', file, message: MESSAGES.cannotPair };
  }
  return { kind: 'accepted', old: o.format, new: n.format };
}
