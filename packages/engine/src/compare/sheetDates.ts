// The calendar day of a date cell (Stage 14 Part C round 2, the owner's answer of 2026-12-17,
// 14.43): "the reader records whether each file uses the 1900 or the 1904 date system
// (workbookPr date1904), and two date cells are compared as the same day on the calendar, so a
// 1904 file against a 1900 file shows neither a false date change nor a missed one".
//
// A date cell keeps the serial its own file stored (model/sheet.ts), so the same day is 1,462
// lower in a 1904 file than in a 1900 one. This is the one place that says whether two such cells
// are the same day; the comparer of Part G calls it for two date cells, each with its own file's
// date system. Nothing else is shifted: a number that is not shown as a date never comes here.

import type { DateSystem } from '../model/sheet.ts';

/** How many days lower the same day is in the 1904 system than in the 1900 system. */
const DAYS_BETWEEN_SYSTEMS = 1462;

const SERIAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * The day number of a stored serial, counted in the 1900 system, or undefined when the text is
 * not a serial (an ISO date, a text). A file with no date system of its own counts from 1900.
 */
function dayNumber(stored: string, system: DateSystem | undefined): number | undefined {
  const text = stored.trim();
  if (!SERIAL.test(text)) return undefined;
  const serial = Number(text);
  if (!Number.isFinite(serial)) return undefined;
  return Math.floor(serial + (system === '1904' ? DAYS_BETWEEN_SYSTEMS : 0));
}

/**
 * Whether two date cells are the same day on the calendar: each is the serial its own file
 * stored, with the date system of that file. The time of day is not part of the day, and a value
 * that is not a serial is never the same day as another (the comparer compares such values as
 * they are stored).
 */
export function sameCalendarDay(
  oldStored: string, oldSystem: DateSystem | undefined,
  newStored: string, newSystem: DateSystem | undefined,
): boolean {
  const oldDay = dayNumber(oldStored, oldSystem);
  const newDay = dayNumber(newStored, newSystem);
  return oldDay !== undefined && newDay !== undefined && oldDay === newDay;
}
