// One comparison, start to finish: front desk, readers, comparer.

import { checkFiles, type InputFile } from './intake/intake.ts';
import { readTxt } from './readers/txt/read.ts';
import { compareText } from './compare/text.ts';
import type { CompareOptions } from './compare/options.ts';
import { MESSAGES, type NoticeMessage } from './model/messages.ts';
import type { ComparisonOutcome } from './model/result.ts';

export interface CompareHooks {
  /** 0 to 1. */
  readonly onProgress?: (fraction: number) => void;
  readonly signal?: AbortSignal;
}

/** Thrown for a pair the front desk accepts but no stage reads yet. Not a user message. */
export class FormatNotBuiltError extends Error {}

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

  if (intake.old !== 'txt' || intake.new !== 'txt') {
    throw new FormatNotBuiltError(`Comparing ${intake.old} with ${intake.new} is not built yet`);
  }
  const oldDoc = readTxt(oldFile.bytes, oldFile.name);
  const newDoc = readTxt(newFile.bytes, newFile.name);
  progress(0.2);

  const changes = compareText(oldDoc, newDoc, options, (f) => progress(0.2 + 0.8 * f));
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
