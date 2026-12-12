// The container of a Word 97-2003 file: our own bounds on the raw bytes, then `cfb` 1.2.2
// (Stage 13 Part E; docs/STAGE13_PLAN.md section 4.3, section 8 and Part E).
//
// **The bounds come first.** `packages/engine/src/intake/cfb.ts` (`inspectContainer`) checks the
// header, counts the directory's entries against `LIMITS.cfbEntries` and walks every sector chain
// with the step cut-off (a chain stops after as many steps as the file has sectors), on the raw
// bytes. Only a container that passes is handed to `cfb`: `cfb` 1.2.2 itself does not refuse a
// FAT cycle (measured in the plan's appendix A.9), so the bounds cannot be left to it, and a
// worse container could hurt it. This file holds the one call to `CFB.read`, and `onOpen` is
// called immediately before it, so a test that counts `onOpen` proves the call is never made for
// a container that fails the check.
//
// **Only four streams are ever read**: `WordDocument`, the table stream the FIB names (`1Table`
// or `0Table`), `Data` and `\005SummaryInformation` ([MS-DOC] 2.1.1, 2.1.2, 2.1.3 and 2.1.6).
// Every other stream and storage (a macro storage, an OLE object's storage, an embedded package)
// is counted for `LIMITS.cfbEntries` by the check and is never taken out of the container, so
// nothing in it can ever be run (the plan's section 5).

import { read as readContainer } from 'cfb';
import { inspectContainer } from '../../intake/cfb.ts';
import { damaged, unsafe } from '../refusal.ts';

/** What the tests watch: the call to `CFB.read`, and every stream the reader takes out. */
export interface ContainerHooks {
  /** Called once, immediately before the bytes are given to `cfb`. */
  readonly onOpen?: () => void;
  /** Called with the name of every stream the reader takes out of the container. */
  readonly onStream?: (name: string) => void;
}

/** The container, opened. A stream is taken out only when it is asked for. */
export interface OpenedContainer {
  /** The `WordDocument` stream ([MS-DOC] 2.1.1). */
  readonly word: Uint8Array;
  /** One stream's bytes, or undefined when the container has no stream of that name. */
  stream(name: string): Uint8Array | undefined;
}

/** The names the reader is allowed to take out ([MS-DOC] 2.1.1, 2.1.2, 2.1.3, 2.1.6). */
export const WORD_STREAM = 'WordDocument';
export const TABLE_STREAMS = ['1Table', '0Table'] as const;
export const DATA_STREAM = 'Data';
export const SUMMARY_STREAM = '\u0005SummaryInformation';

/**
 * `cfb` hands back its streams as a plain array of bytes (it only builds a `Buffer` when Node
 * gives it one), so they are copied into a `Uint8Array` of exactly the stream's own size.
 */
function toBytes(content: unknown, size: number): Uint8Array | undefined {
  if (content === undefined || content === null) return undefined;
  if (content instanceof Uint8Array) return content.length === size ? content : content.slice(0, size);
  if (!Array.isArray(content)) return undefined;
  const out = new Uint8Array(size);
  const count = Math.min(size, content.length);
  for (let at = 0; at < count; at++) {
    const value = content[at];
    out[at] = typeof value === 'number' ? value & 0xff : 0;
  }
  return out;
}

/**
 * Open one Compound File container.
 *
 * A container that fails our own check is refused here, before `CFB.read` is called: too many
 * entries and a chain that cycles or runs off the file are refused as unsafe, and a header this
 * code cannot read, or a container that is not a Word 97-2003 file (no `WordDocument` stream, or
 * one whose first two bytes are not `0xA5EC`), is refused as damaged. Both are messages the
 * engine already has; no new wording is introduced.
 */
export function openContainer(bytes: Uint8Array, hooks?: ContainerHooks): OpenedContainer {
  const verdict = inspectContainer(bytes);
  if (verdict.kind === 'unreadable') {
    throw verdict.reason === 'entries' || verdict.reason === 'chain' ? unsafe() : damaged();
  }
  if (verdict.kind !== 'word') throw damaged();

  hooks?.onOpen?.();
  let entries: { name: string; type: number; size: number; content?: unknown }[];
  try {
    entries = readContainer(bytes, { type: 'array' }).FileIndex as unknown as typeof entries;
  } catch {
    // The container passed our own check and `cfb` still refused it: it is not one this reader opens.
    throw damaged();
  }

  const stream = (name: string): Uint8Array | undefined => {
    // Only a stream (type 2) is ever taken out; a storage of the same name is not a stream.
    const found = entries.find((entry) => entry.name === name && entry.type === 2);
    if (!found) return undefined;
    hooks?.onStream?.(name);
    return toBytes(found.content, found.size);
  };

  const word = stream(WORD_STREAM);
  if (!word) throw damaged();
  return { word, stream };
}
