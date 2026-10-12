// One comparison, start to finish: front desk, readers, comparer.

import { checkFiles, type InputFile } from './intake/intake.ts';
import { readTxt } from './readers/txt/read.ts';
import { readMd } from './readers/md/read.ts';
import { readDocx } from './readers/docx/read.ts';
import { readPdfText } from './readers/pdf/read.ts';
import { ReadRefusal } from './readers/refusal.ts';
import type { DocumentModel } from './model/document.ts';
import { compareText } from './compare/text.ts';
import { compareProperties } from './compare/properties.ts';
import { compareHeadersFooters } from './compare/headers.ts';
import type { CompareOptions } from './compare/options.ts';
import { MESSAGES, type NoticeMessage } from './model/messages.ts';
import type { ComparisonOutcome, Refusal } from './model/result.ts';
import type { FileFormat } from './model/file.ts';

export interface CompareHooks {
  /** 0 to 1. */
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
  /** Called with both files as read, so the document views need not read them again. */
  readonly onDocuments?: (oldDoc: DocumentModel, newDoc: DocumentModel) => void;
}

/**
 * TEMPORARY (SPEC "Stage 3 decisions"): formats the front desk accepts but no
 * stage reads yet, with the stage that must delete each entry when it builds
 * that format's reader. When the last entry goes, delete this table, its check
 * below and MESSAGES.notBuiltYet.
 *
 * A format whose reader is being built stays here until the reader is
 * complete (Stage 4 decision 51), so the site never shows a half-built
 * format. The answer key reaches such a reader through
 * compareWithUnfinishedReaders.
 */
const NOT_BUILT_YET: Partial<Record<FileFormat, string>> = {
  pdf: 'Stage 4', png: 'Stage 5', jpg: 'Stage 5', webp: 'Stage 5', svg: 'Stage 6',
};

/** The readers built so far, by format. */
const DOCUMENT_READERS: Partial<Record<FileFormat, (bytes: Uint8Array, name: string) => DocumentModel>> = {
  txt: readTxt,
  md: readMd,
  docx: readDocx,
};

/** Read a document file into the shared language. Undefined for a format with no reader yet. */
export function readDocument(format: FileFormat, bytes: Uint8Array, name: string): DocumentModel | undefined {
  return DOCUMENT_READERS[format]?.(bytes, name);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Read one side, turning a reader's refusal (damaged, unsafe, password) into a refusal of that file. */
function readSide(format: FileFormat, file: InputFile, side: 'old' | 'new'): DocumentModel | Refusal {
  try {
    const doc = readDocument(format, file.bytes, file.name);
    // Pairing (locked decision 6) and NOT_BUILT_YET leave only formats with a reader here.
    if (!doc) throw new Error(`no reader for ${format}`);
    return doc;
  } catch (error) {
    if (error instanceof ReadRefusal) return { kind: 'refused', file: side, message: error.refusal };
    throw error;
  }
}

export function compareFiles(
  oldFile: InputFile, newFile: InputFile, options: CompareOptions = {}, hooks: CompareHooks = {},
): Promise<ComparisonOutcome> {
  return run(oldFile, newFile, options, hooks, false);
}

/**
 * compareFiles, but formats whose reader is still being built are read too
 * (NOT_BUILT_YET is skipped). For the answer key (`npm run eval`) and tests
 * only; never exported to the site.
 */
export function compareWithUnfinishedReaders(
  oldFile: InputFile, newFile: InputFile, options: CompareOptions = {}, hooks: CompareHooks = {},
): Promise<ComparisonOutcome> {
  return run(oldFile, newFile, options, hooks, true);
}

async function run(
  oldFile: InputFile, newFile: InputFile, options: CompareOptions, hooks: CompareHooks, unfinished: boolean,
): Promise<ComparisonOutcome> {
  const progress = (f: number) => {
    hooks.signal?.throwIfAborted();
    hooks.onProgress?.(f);
  };
  progress(0);
  const intake = checkFiles(oldFile, newFile);
  if (intake.kind === 'refused') return intake;
  progress(0.05);

  if (unfinished && intake.old === 'pdf' && intake.new === 'pdf') {
    // Part C1 (decision 69): only the PDF reader's refusals come out; PDF text is not compared yet.
    for (const [file, side] of [[oldFile, 'old'], [newFile, 'new']] as const) {
      try {
        await readPdfText(file.bytes, hooks.signal ? { signal: hooks.signal } : {});
      } catch (error) {
        if (error instanceof ReadRefusal) return { kind: 'refused', file: side, message: error.refusal };
        throw error;
      }
    }
    return { kind: 'refused', file: 'both', message: MESSAGES.notBuiltYet };
  }
  const built = (format: FileFormat) => !(format in NOT_BUILT_YET) || (unfinished && format in DOCUMENT_READERS);
  if (!built(intake.old) || !built(intake.new)) {
    // TEMPORARY, see NOT_BUILT_YET.
    return { kind: 'refused', file: 'both', message: MESSAGES.notBuiltYet };
  }
  const oldDoc = readSide(intake.old, oldFile, 'old');
  if (oldDoc.kind === 'refused') return oldDoc;
  const newDoc = readSide(intake.new, newFile, 'new');
  if (newDoc.kind === 'refused') return newDoc;
  hooks.onDocuments?.(oldDoc, newDoc);
  progress(0.2);

  // Whole-file property changes come first, then headers and footers, then the story in reading order.
  const changes = [
    ...compareProperties(oldDoc, newDoc),
    ...compareHeadersFooters(oldDoc, newDoc, options),
    ...compareText(oldDoc, newDoc, options, (f) => progress(0.2 + 0.8 * f)),
  ];
  const notices: NoticeMessage[] = [];
  if (sameBytes(oldFile.bytes, newFile.bytes)) notices.push(MESSAGES.identical);
  else {
    if (changes.length === 0) notices.push(MESSAGES.noDifferences);
    // Decision 64: what either Word file has that is not compared. Never a change, never counted.
    const notCompared = new Set([...(oldDoc.notCompared ?? []), ...(newDoc.notCompared ?? [])]);
    if (notCompared.has('pictures')) notices.push(MESSAGES.wordPicturesNotCompared);
    if (notCompared.has('notes')) notices.push(MESSAGES.wordNotesNotCompared);
  }
  return {
    kind: 'result',
    changes,
    fileDetails: { old: oldDoc.details, new: newDoc.details },
    notices,
  };
}
