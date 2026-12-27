// The moment of a date cell (Stage 14 Part C round 3, the owner's answer of 2026-12-17, 14.44,
// which makes 14.43 exact): "two date cells are compared by their day and their time, to the
// millisecond (the finest step a spreadsheet stores), after the 1904 shift. Mon 9:00 against Mon
// 17:00 is a change; the same moment in a 1900 file and a 1904 file is not. The stored value is
// still shown as the file stores it."
//
// A date cell keeps the serial its own file stored (model/sheet.ts), so the same moment is 1,462
// days lower in a 1904 file than in a 1900 one. This is the one place that says whether two such
// cells are the same moment; the comparer of Part G calls it for two date cells, each with its own
// file's date system. Nothing else is shifted: a number that is not shown as a date never comes
// here. The count of milliseconds itself is exported for the comparer's keys (compare/sheetValues.ts),
// so the key of a date and `sameMoment` count a moment the same way.

import type { DateSystem } from '../model/sheet.ts';

/** The milliseconds in a day: the unit a serial is counted in, and the finest step a file stores. */
const MILLISECONDS_PER_DAY = 86_400_000;

/** How many days lower the same moment is in the 1904 system than in the 1900 system. */
const DAYS_BETWEEN_SYSTEMS = 1462;

const SERIAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * The whole milliseconds of a stored serial, counted from the 1900 system's day 0, or undefined
 * when the text is not a serial (an ISO date, a text) or is too large to count in whole
 * milliseconds. A file with no date system of its own counts from 1900.
 *
 * The serial is turned into milliseconds on its own and the 1904 shift is then added as whole
 * milliseconds, so no float is added before the count. Every date a spreadsheet can hold
 * (up to 31 December 9999, serial 2,958,465) stays well inside the integers a double holds exactly.
 */
export function millisecondsSince1900(stored: string, system: DateSystem | undefined): number | undefined {
  const text = stored.trim();
  if (!SERIAL.test(text)) return undefined;
  const serial = Number(text);
  if (!Number.isFinite(serial)) return undefined;
  const milliseconds = serial * MILLISECONDS_PER_DAY;
  if (!Number.isFinite(milliseconds)) return undefined;
  return Math.round(milliseconds)
    + (system === '1904' ? DAYS_BETWEEN_SYSTEMS * MILLISECONDS_PER_DAY : 0);
}

/**
 * Whether two date cells are the same moment: each is the serial its own file stored, with the
 * date system of that file. Both are counted in whole milliseconds and the two integers must be
 * equal, so the same day at another time is a change, a difference under half a millisecond is the
 * same moment, and one whole millisecond is a change. A value that is not a serial is never the
 * same moment as another (the comparer compares such values as they are stored).
 */
export function sameMoment(
  oldStored: string, oldSystem: DateSystem | undefined,
  newStored: string, newSystem: DateSystem | undefined,
): boolean {
  const oldMilliseconds = millisecondsSince1900(oldStored, oldSystem);
  const newMilliseconds = millisecondsSince1900(newStored, newSystem);
  return oldMilliseconds !== undefined && newMilliseconds !== undefined
    && oldMilliseconds === newMilliseconds;
}
