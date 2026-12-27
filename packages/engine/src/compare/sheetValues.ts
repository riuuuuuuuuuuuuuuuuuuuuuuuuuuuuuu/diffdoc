// The values of two cells (Stage 14 Part G1, docs/STAGE14_PLAN.md Part G, and the owner's answers
// of 2026-12-28 to 14.82 and 14.84).
//
// Three things live here and nowhere else:
// - `sameValue`: whether two cells hold the same value. 14.84: "Two numbers are the same when they
//   are the same at 15 digits, as in Excel. A number and the same characters stored as a text are
//   different." Two date cells are the same moment by `sameMoment` (14.43, 14.44), each with its own
//   file's date system. An empty text against an empty cell is no change (the note from Part E).
//   The three text switches (14.27) apply to a text cell that has no formula, and to nothing else:
//   never a number, a date, a boolean, an error or a formula.
// - `valueHash`: a key that two cells with the same value share, for lining up rows and columns. It
//   is a key and not the rule: the rule is `sameValue`, which the cell pass always asks.
// - `showValue`: what a card says a value is, in ONE function (value, number format and date system
//   in, text out), so Part H can change it in one place. 14.82: "A change shows a date as a date
//   ("2026-12-24", with the time only when there is one) and not as the number the file stores.
//   This replaces the last sentence of 14.43 and of 14.44." A number is written at 15 digits with
//   no format applied, a boolean and an error as Excel writes them.

import type { CellValue, DateSystem } from '../model/sheet.ts';
import { normalizeText, type CompareOptions } from './options.ts';
import { millisecondsSince1900, sameMoment } from './sheetDates.ts';
import { numberText } from '../readers/xls/formula.ts';
import { Mixer } from './sheetHash.ts';

/** A stored serial, as `sheetDates.ts` reads one. */
const SERIAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

/**
 * A number at 15 significant digits (14.84): the number toPrecision(15) writes, read back. Two
 * numbers are the same when these are equal. A whole number of 15 digits or fewer is already itself
 * at 15 digits, so it is taken as it is (toPrecision is slow).
 */
const atFifteen = (n: number): number => (Number.isInteger(n) && Math.abs(n) < 1e15 ? n : Number(n.toPrecision(15)));

/** Whether two numbers are the same at 15 digits; the same number is, without writing either. */
const sameNumber = (a: number, b: number): boolean => a === b || atFifteen(a) === atFifteen(b);

/**
 * The text of a text cell as the comparison sees it: as stored when the cell has a formula (the
 * switches never touch a formula, 14.27), else as the switches see it.
 */
function textAsSeen(text: string, hasFormula: boolean, options: CompareOptions): string {
  return hasFormula ? text : normalizeText(text, options);
}

/**
 * Whether a cell holds no value: no cell, a cell with only a format, or a text that is empty (or
 * that the switches see as empty, for a text cell with no formula). An empty text against an empty
 * cell is no change.
 */
export function holdsNoValue(value: CellValue | undefined, hasFormula: boolean, options: CompareOptions): boolean {
  if (value === undefined || value.kind === 'empty') return true;
  return value.kind === 'text' && textAsSeen(value.text, hasFormula, options) === '';
}


const mixer = new Mixer();

/**
 * The key of a cell's value for lining up rows and columns (compare/sheetHash.ts): 0 for no value,
 * else a number mixed from the kind and the value as the comparison sees it. A number and a date
 * that stores the same number share a key (a date is a number the file shows as a date), and the
 * 1904 shift is taken off a date's key; a date written out keeps its text.
 */
export function valueHash(value: CellValue | undefined, system: DateSystem | undefined, hasFormula: boolean, options: CompareOptions): number {
  if (value === undefined) return 0;
  switch (value.kind) {
    case 'text': {
      const text = textAsSeen(value.text, hasFormula, options);
      return text === '' ? 0 : mixer.reset().int(1).text(text).value;
    }
    case 'number': return mixer.reset().int(2).num(atFifteen(value.number) || 0).value;
    case 'boolean': return mixer.reset().int(3).int(value.boolean ? 1 : 0).value;
    case 'error': return mixer.reset().int(4).text(value.error).value;
    case 'date': {
      const milliseconds = millisecondsSince1900(value.stored, system);
      return milliseconds === undefined
        ? mixer.reset().int(5).text(value.stored).value
        : mixer.reset().int(2).num(atFifteen(milliseconds / 86_400_000) || 0).value;
    }
    case 'empty': return 0;
  }
}

/**
 * Whether two cells hold the same value (14.84, 14.43, 14.44, 14.27). Each cell is given with its
 * own file's date system and whether it has a formula.
 *
 * - No value on both sides (no cell, a format only, an empty text) is the same.
 * - Two numbers are the same at 15 digits.
 * - Two dates are the same moment (`sameMoment`); two dates written out are the same text.
 * - A number and a date are the same when the date stores that number, at 15 digits: the date is
 *   the number shown as a date, so the change is its number format (a Formatting changed card).
 * - Two texts are the same as the switches see them when neither cell has a formula, and as stored
 *   when either has one.
 * - Any other two kinds are different: "12" the text against 12 the number is a change.
 */
export function sameValue(
  a: CellValue | undefined, aSystem: DateSystem | undefined, aFormula: boolean,
  b: CellValue | undefined, bSystem: DateSystem | undefined, bFormula: boolean,
  options: CompareOptions,
): boolean {
  const aNone = holdsNoValue(a, aFormula, options);
  const bNone = holdsNoValue(b, bFormula, options);
  if (aNone || bNone) return aNone && bNone;
  const x = a!;
  const y = b!;
  if (x.kind === 'number' && y.kind === 'number') return sameNumber(x.number, y.number);
  if (x.kind === 'date' && y.kind === 'date') {
    const serials = SERIAL.test(x.stored.trim()) && SERIAL.test(y.stored.trim());
    return serials ? sameMoment(x.stored, aSystem, y.stored, bSystem) : x.stored === y.stored;
  }
  if (x.kind === 'number' && y.kind === 'date') return sameStoredNumber(x.number, y.stored);
  if (x.kind === 'date' && y.kind === 'number') return sameStoredNumber(y.number, x.stored);
  if (x.kind === 'text' && y.kind === 'text') {
    // The switches see the two texts only when neither came from a formula.
    const stored = aFormula || bFormula;
    return textAsSeen(x.text, stored, options) === textAsSeen(y.text, stored, options);
  }
  if (x.kind === 'boolean' && y.kind === 'boolean') return x.boolean === y.boolean;
  if (x.kind === 'error' && y.kind === 'error') return x.error === y.error;
  return false;
}

/** Whether a date stores this number, at 15 digits (no shift: the two are read in their own files). */
function sameStoredNumber(number: number, stored: string): boolean {
  const text = stored.trim();
  if (!SERIAL.test(text)) return false;
  return sameNumber(number, Number(text));
}

// ---------------------------------------------------------------------------
// What a card says a value is (14.82, 14.84).

/** A number at 15 significant digits, with no format applied, as Excel and LibreOffice write it. */
function showNumber(n: number): string {
  const rounded = Number(n.toPrecision(15));
  const value = Object.is(rounded, -0) ? 0 : rounded;
  try {
    return numberText(value);
  } catch {
    // A number Excel cannot hold (a subnormal double) is written as JavaScript writes it.
    return String(value);
  }
}

const two = (n: number): string => String(n).padStart(2, '0');

/** "09:00", "09:00:30" or "09:00:30.250": the time of a day, with the seconds only when there are any. */
function showTime(hours: number, minutes: number, seconds: number, milliseconds: number): string {
  let text = `${two(hours)}:${two(minutes)}`;
  if (seconds !== 0 || milliseconds !== 0) text += `:${two(seconds)}`;
  if (milliseconds !== 0) text += `.${String(milliseconds).padStart(3, '0')}`;
  return text;
}

/** "2026-12-24" for a day of the calendar. */
const showDay = (year: number, month: number, day: number): string =>
  `${String(year).padStart(4, '0')}-${two(month)}-${two(day)}`;

const MILLISECONDS_PER_DAY = 86_400_000;

/**
 * A serial date in its file's date system (14.82): "2026-12-24", "2026-12-24 09:00", or "09:00" for
 * a time alone (a serial from 0 to below 1). In the 1900 system the days below 61 are Excel's own:
 * day 1 is 1900-01-01 and day 60 is 1900-02-29, the day Excel counts that the calendar does not
 * have; from day 61 on, the days are the calendar's. In the 1904 system day 0 is 1904-01-01.
 * A negative serial is no date, and is written as the number it is.
 */
function showSerialDate(serial: number, system: DateSystem | undefined): string {
  if (!(serial >= 0) || !Number.isFinite(serial)) return showNumber(serial);
  const total = Math.round(serial * MILLISECONDS_PER_DAY);
  const days = Math.floor(total / MILLISECONDS_PER_DAY);
  let rest = total - days * MILLISECONDS_PER_DAY;
  const hours = Math.floor(rest / 3_600_000);
  rest -= hours * 3_600_000;
  const minutes = Math.floor(rest / 60_000);
  rest -= minutes * 60_000;
  const seconds = Math.floor(rest / 1000);
  const milliseconds = rest - seconds * 1000;
  const time = showTime(hours, minutes, seconds, milliseconds);
  const hasTime = total !== days * MILLISECONDS_PER_DAY;
  if (days === 0 && system !== '1904') return time;
  if (days === 0 && serial < 1 && hasTime) return time;
  let day: string;
  if (system === '1904') {
    day = utcDay(Date.UTC(1904, 0, 1) + days * MILLISECONDS_PER_DAY);
  } else if (days < 60) {
    day = utcDay(Date.UTC(1900, 0, 1) + (days - 1) * MILLISECONDS_PER_DAY);
  } else if (days === 60) {
    day = '1900-02-29';
  } else {
    day = utcDay(Date.UTC(1899, 11, 30) + days * MILLISECONDS_PER_DAY);
  }
  return hasTime ? `${day} ${time}` : day;
}

/** The calendar day of a moment counted in UTC milliseconds. */
function utcDay(milliseconds: number): string {
  const date = new Date(milliseconds);
  return showDay(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** An ISO 8601 date, with or without its time, as the ODS reader keeps it ("2026-12-24T09:00:00"). */
const ISO_DATE = /^(-?\d{4,})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?(Z|[+-]\d{2}:?\d{2})?$/;
/** An ISO 8601 duration of a time cell, as the ODS reader keeps it ("PT09H00M00S"). */
const ISO_DURATION = /^(-)?P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/;

/** The milliseconds of a fraction of a second written as digits ("25" is 250 ms), rounded to whole ones. */
const fractionMilliseconds = (digits: string | undefined): number =>
  (digits === undefined ? 0 : Math.round(Number(`0.${digits}`) * 1000));

/** A date written out (an ODS date or time cell, an XLSX cell of type "d"), shown the same way, or as stored when it is not one. */
function showWrittenDate(stored: string): string {
  const date = ISO_DATE.exec(stored);
  if (date !== null) {
    const [, year, month, day, h, m, s, fraction, zone] = date;
    const text = `${year}-${month}-${day}`;
    if (h === undefined) return zone === undefined ? text : `${text} ${zone}`;
    const milliseconds = Math.min(999, fractionMilliseconds(fraction));
    const timeIsZero = Number(h) === 0 && Number(m) === 0 && Number(s ?? 0) === 0 && milliseconds === 0;
    const shown = timeIsZero ? text : `${text} ${showTime(Number(h), Number(m), Number(s ?? 0), milliseconds)}`;
    return zone === undefined ? shown : `${shown} ${zone}`;
  }
  const duration = ISO_DURATION.exec(stored);
  if (duration !== null) {
    const [, minus, d, h, m, s] = duration;
    const totalSeconds = Number(s ?? 0);
    const wholeSeconds = Math.floor(totalSeconds);
    const milliseconds = Math.round((totalSeconds - wholeSeconds) * 1000);
    const hours = Number(d ?? 0) * 24 + Number(h ?? 0);
    return `${minus ?? ''}${showTime(hours, Number(m ?? 0), wholeSeconds, milliseconds)}`;
  }
  return stored;
}

/**
 * What a card says a value is: the ONE function for it (14.82, 14.84), so Part H can change it in
 * one place. The value, its number format and its file's date system in; the text out.
 *
 * - A text: the text.
 * - A number: at 15 significant digits with no format applied ("1400", "0.3", "1.5E+21").
 * - A date: as a date, "2026-12-24", with the time only when there is one ("2026-12-24 09:00");
 *   a time alone as a time ("09:00"); both date systems; Excel's own days below 61.
 * - A boolean: TRUE or FALSE; an error: as Excel writes it ("#N/A").
 * - No value: the empty text.
 *
 * The number format is taken in and not yet applied: a value is shown with no format, as the
 * owner's answers say; it is here so the place to apply it is this function.
 */
export function showValue(value: CellValue | undefined, numberFormat: string | undefined, system: DateSystem | undefined): string {
  void numberFormat;
  if (value === undefined) return '';
  switch (value.kind) {
    case 'text': return value.text;
    case 'number': return showNumber(value.number);
    case 'boolean': return value.boolean ? 'TRUE' : 'FALSE';
    case 'error': return value.error;
    case 'empty': return '';
    case 'date': {
      const text = value.stored.trim();
      return SERIAL.test(text) ? showSerialDate(Number(text), system) : showWrittenDate(value.stored);
    }
  }
}
