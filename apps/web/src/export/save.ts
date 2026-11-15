// The save step of every export (Stage 9 Part B, plan decision 9): the file is made on the device
// (EXP-6) and saved with the browser's own download: a Blob, a link with `download`, clicked, and
// the Blob's URL released after. Nothing is sent anywhere.
import { localDate } from './model.ts';

/** Characters a file name may not hold on Windows, macOS or Linux, and control characters. */
const UNSAFE = /[<>:"/\\|?*\u0000-\u001f\u007f]/g;

/**
 * `diffdoc-<new file name>-2026-11-15.json` (plan decision 9): the new file's name without its
 * extension, cut to 60 characters, any character unsafe in a file name made "-". The date is the
 * export's own, in local time.
 */
export function exportFileName(newName: string, extension: string, at: Date, zoneOffsetMinutes: number): string {
  const dot = newName.lastIndexOf('.');
  const stem = dot > 0 ? newName.slice(0, dot) : newName;
  // Cut by characters, not UTF-16 units, so a name is never cut inside a character.
  const cut = Array.from(stem).slice(0, 60).join('').replace(UNSAFE, '-').replace(/^[ .]+|[ .]+$/g, '') || 'result';
  return `diffdoc-${cut}-${localDate(at, zoneOffsetMinutes)}.${extension}`;
}

/** How long the Blob's URL is kept after the click: the browser has started the download by then. */
const RELEASE_AFTER_MS = 10_000;

/** Saves `blob` as `name` with the browser's own download. */
export function saveFile(name: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), RELEASE_AFTER_MS);
}
