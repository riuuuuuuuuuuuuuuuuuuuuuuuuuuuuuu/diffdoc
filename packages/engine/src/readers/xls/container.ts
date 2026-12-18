// The container of an Excel 97-2003 file: our own bounds on the raw bytes, then `cfb` 1.2.2
// (Stage 14 Part E; docs/STAGE14_PLAN.md section 6.3 and Part E).
//
// **The bounds come first.** `packages/engine/src/intake/cfb.ts` (`inspectContainer`) checks the
// header, counts the directory's entries against `LIMITS.cfbEntries` and walks every sector chain
// with the step cut-off (a chain stops after as many steps as the file has sectors), on the raw
// bytes. Only a container that passes is handed to `cfb`: `cfb` 1.2.2 itself does not refuse a
// FAT cycle (measured in the Stage 13 plan's appendix A.9), so the bounds cannot be left to it.
// This file holds the one call to `CFB.read`, and `onOpen` is called immediately before it, so a
// test that counts `onOpen` proves the call is never made for a container that fails the check.
//
// **Only two streams are ever taken out**: `Workbook` ([MS-XLS] 2.1.1) and the
// `\005SummaryInformation` stream the DOC reader takes out, which holds the document properties
// (the owner's answer of 2026-12-18, 14.50). Every other stream and storage (a macro storage and
// its `Module1`, `_VBA_PROJECT`, `dir` and `__SRP_*` streams, the
// `\005DocumentSummaryInformation` stream, `MsoDataStore`, `Ctls`, `ObjectPool`) is counted for
// `LIMITS.cfbEntries` by the check and is never taken out of the container, so nothing in it can
// ever run or be read (the plan's section 8.2).

import { read as readContainer } from 'cfb';
import { inspectContainer } from '../../intake/cfb.ts';
import { ReadRefusal, damaged, unsafe } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { SUMMARY_STREAM } from '../doc/container.ts';

/** What the tests watch: the call to `CFB.read`, and every stream the reader takes out. */
export interface ContainerHooks {
  /** Called once, immediately before the bytes are given to `cfb`. */
  readonly onOpen?: () => void;
  /** Called with the name of every stream the reader takes out of the container. */
  readonly onStream?: (name: string) => void;
}

/** The two streams the reader takes out ([MS-XLS] 2.1.1, and 14.50). */
export const WORKBOOK_STREAM = 'Workbook';

/** The name a BIFF5 (or older) workbook gives its stream: a format this reader does not read. */
export const BOOK_STREAM = 'Book';

/**
 * A workbook saved by Excel 95 or older (a BIFF5 or older BOF, or a stream named `Book` instead of
 * `Workbook`) is refused with the owner's sentence of 2026-12-18 (14.51), word for word.
 */
export const notBiff8 = (): ReadRefusal => new ReadRefusal(MESSAGES.xlsExcel95OrOlder);

/**
 * `cfb` hands back its streams as a plain array of bytes in the browser (it only builds a `Buffer`
 * when Node gives it one), so they are copied into a `Uint8Array`. The copy is as long as the
 * bytes `cfb` holds and never as long as the size the directory entry declares: a container may
 * declare a size its chain does not hold, and an allocation of that size would be the container's
 * word and not the file's. (`cfb` has already cut the stream to the size the entry declares.)
 */
function streamBytes(content: unknown): Uint8Array | undefined {
  if (content instanceof Uint8Array) return content;
  if (!Array.isArray(content)) return undefined;
  const out = new Uint8Array(content.length);
  for (let at = 0; at < content.length; at++) {
    const value: unknown = content[at];
    out[at] = typeof value === 'number' ? value & 0xff : 0;
  }
  return out;
}

/** The container opened: the workbook stream, and the summary-information stream when it holds one. */
export interface OpenedWorkbook {
  /** The `Workbook` stream ([MS-XLS] 2.1.1). */
  readonly workbook: Uint8Array;
  /** The `\005SummaryInformation` stream the DOC reader takes out (14.50), when the container holds one. */
  readonly summary: Uint8Array | undefined;
}

/**
 * Open one Compound File container and take out its `Workbook` stream and, when it has one, its
 * `\005SummaryInformation` stream (14.50).
 *
 * A container that fails our own check is refused here, before `CFB.read` is called: too many
 * entries and a chain that cycles or runs off the file are refused as unsafe, and a header this
 * code cannot read, or a container that is not an Excel 97-2003 file (a Word 97-2003 file, or one
 * with no workbook stream at all), is refused as damaged. Both are messages the engine already
 * has; no new wording is introduced.
 */
export function openWorkbook(bytes: Uint8Array, hooks?: ContainerHooks): OpenedWorkbook {
  const verdict = inspectContainer(bytes);
  if (verdict.kind === 'unreadable') {
    throw verdict.reason === 'entries' || verdict.reason === 'chain' ? unsafe() : damaged();
  }
  if (verdict.kind !== 'other') throw damaged();

  hooks?.onOpen?.();
  let entries: { name: string; type: number; size: number; content?: unknown }[];
  try {
    entries = readContainer(bytes, { type: 'array' }).FileIndex as unknown as typeof entries;
  } catch {
    // The container passed our own check and `cfb` still refused it: it is not one this reader opens.
    throw damaged();
  }

  // Only a stream (type 2) is ever taken out; a storage of the same name is not a stream.
  const found = entries.find((entry) => entry.name === WORKBOOK_STREAM && entry.type === 2);
  if (!found) {
    // A `Book` stream is looked at by name only, and is never taken out.
    if (entries.some((entry) => entry.name === BOOK_STREAM && entry.type === 2)) throw notBiff8();
    throw damaged();
  }
  hooks?.onStream?.(WORKBOOK_STREAM);
  const workbook = streamBytes(found.content);
  if (!workbook) throw damaged();

  // 14.50: the summary-information stream the DOC reader takes out, and no other. It is read by
  // the DOC reader's own code (readers/doc/properties.ts), as data and never as anything else.
  const held = entries.find((entry) => entry.name === SUMMARY_STREAM && entry.type === 2);
  let summary: Uint8Array | undefined;
  if (held !== undefined) {
    hooks?.onStream?.(SUMMARY_STREAM);
    summary = streamBytes(held.content);
  }
  return { workbook, summary };
}
