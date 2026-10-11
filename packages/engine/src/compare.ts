// One comparison, start to finish: front desk, readers, comparer.

import { checkFiles, type InputFile } from './intake/intake.ts';
import { readTxt } from './readers/txt/read.ts';
import { readMd } from './readers/md/read.ts';
import type { DocumentModel } from './model/document.ts';
import { compareText } from './compare/text.ts';
import { compareProperties } from './compare/properties.ts';
import type { CompareOptions } from './compare/options.ts';
import { MESSAGES, type NoticeMessage } from './model/messages.ts';
import type { ComparisonOutcome } from './model/result.ts';
import type { FileFormat } from './model/file.ts';

export interface CompareHooks {
  /** 0 to 1. */
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
}

/**
 * TEMPORARY (SPEC "Stage 3 decisions"): formats the front desk accepts but no
 * stage reads yet, with the stage that must delete each entry when it builds
 * that format's reader. When the last entry goes, delete this table, its check
 * below and MESSAGES.notBuiltYet.
 */
const NOT_BUILT_YET: Partial<Record<FileFormat, string>> = {
  docx: 'Stage 4', pdf: 'Stage 4', png: 'Stage 5', jpg: 'Stage 5', webp: 'Stage 5', svg: 'Stage 6',
};

/** The readers built so far, by format. */
const DOCUMENT_READERS: Partial<Record<FileFormat, (bytes: Uint8Array, name: string) => DocumentModel>> = {
  txt: readTxt,
  md: readMd,
};

/** Read a TXT or Markdown file into the shared language. Undefined for a format with no reader yet. */
export function readDocument(format: FileFormat, bytes: Uint8Array, name: string): DocumentModel | undefined {
  return DOCUMENT_READERS[format]?.(bytes, name);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export async function compareFiles(
  oldFile: InputFile, newFile: InputFile, options: CompareOptions = {}, hooks: CompareHooks = {},
): Promise<ComparisonOutcome> {
  const progress = (f: number) => {
    hooks.signal?.throwIfAborted();
    hooks.onProgress?.(f);
  };
  progress(0);
  const intake = checkFiles(oldFile, newFile);
  if (intake.kind === 'refused') return intake;
  progress(0.05);

  if (intake.old in NOT_BUILT_YET || intake.new in NOT_BUILT_YET) {
    // TEMPORARY, see NOT_BUILT_YET.
    return { kind: 'refused', file: 'both', message: MESSAGES.notBuiltYet };
  }
  const oldDoc = readDocument(intake.old, oldFile.bytes, oldFile.name);
  const newDoc = readDocument(intake.new, newFile.bytes, newFile.name);
  // Pairing (locked decision 6) and NOT_BUILT_YET leave only formats with a reader here.
  if (!oldDoc || !newDoc) throw new Error(`no reader for ${intake.old} and ${intake.new}`);
  progress(0.2);

  // Whole-file property changes come first, then the story in reading order.
  const changes = [
    ...compareProperties(oldDoc, newDoc),
    ...compareText(oldDoc, newDoc, options, (f) => progress(0.2 + 0.8 * f)),
  ];
  const notices: NoticeMessage[] = [];
  if (sameBytes(oldFile.bytes, newFile.bytes)) notices.push(MESSAGES.identical);
  else if (changes.length === 0) notices.push(MESSAGES.noDifferences);
  return {
    kind: 'result',
    changes,
    fileDetails: { old: oldDoc.details, new: newDoc.details },
    notices,
  };
}
