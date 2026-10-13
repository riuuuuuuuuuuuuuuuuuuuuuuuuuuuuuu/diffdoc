// The File details panel (SPEC 3.11; Stage 4 decision 84): facts about the two
// files, old and new side by side. Display only: never a change, never
// counted, never in the change list.

import type { FileDetails } from '../model/file.ts';

/** File sizes as the mockup writes them ("452 KB"): bytes under 1,000, then whole KB, then MB with one decimal (Stage 3 decision 20). */
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`;
  if (bytes < 999_500) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export interface DetailRow {
  readonly label: string;
  readonly old: string;
  readonly new: string;
}

/** Formats with pages (3.11: "page count, for documents"). TXT and Markdown have none. */
const PAGED = new Set(['docx', 'pdf']);

/**
 * The rows of the panel: file name, size and format, and the page count for
 * Word and PDF. A Word file that does not know its pages shows "Unknown".
 * Image dimensions and resolution come with the image readers (Stage 5).
 */
export function fileDetailRows(oldFile: FileDetails, newFile: FileDetails): DetailRow[] {
  const rows: DetailRow[] = [
    { label: 'File name', old: oldFile.name, new: newFile.name },
    { label: 'File size', old: formatSize(oldFile.sizeBytes), new: formatSize(newFile.sizeBytes) },
    { label: 'Format', old: oldFile.format.toUpperCase(), new: newFile.format.toUpperCase() },
  ];
  if (PAGED.has(oldFile.format) || PAGED.has(newFile.format)) {
    const pages = (d: FileDetails) => (d.pageCount !== undefined ? String(d.pageCount) : 'Unknown');
    rows.push({ label: 'Pages', old: pages(oldFile), new: pages(newFile) });
  }
  return rows;
}
