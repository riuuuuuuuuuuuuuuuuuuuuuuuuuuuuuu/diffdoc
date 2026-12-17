// The calendar day of a date cell (Stage 14 Part C round 2, the owner's answer of 2026-12-17,
// 14.43): two serials, each with its own file's date system, are the same day or not.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameCalendarDay } from './sheetDates.ts';

test('two cells of one system are the same day when their day numbers are equal', () => {
  assert.equal(sameCalendarDay('46346', '1900', '46346', '1900'), true);
  assert.equal(sameCalendarDay('46346', '1900', '46347', '1900'), false);
  assert.equal(sameCalendarDay('44884', '1904', '44884', '1904'), true);
  assert.equal(sameCalendarDay('44884', '1904', '44885', '1904'), false);
});

test('a 1904 file against a 1900 file: the same day is 1,462 lower, so it is not a change', () => {
  // The same day is serial 46346 in a 1900 file and serial 44884 in a 1904 one.
  assert.equal(sameCalendarDay('46346', '1900', '44884', '1904'), true);
  assert.equal(sameCalendarDay('44884', '1904', '46346', '1900'), true);
  // A real change of a day is still a change in either system.
  assert.equal(sameCalendarDay('46346', '1900', '44885', '1904'), false);
  assert.equal(sameCalendarDay('46347', '1900', '44884', '1904'), false);
});

test('a 1904 file against a 1900 file: the same serial is not the same day, so it is not a missed change', () => {
  // Without the date system the two cells would look equal (46346 = 46346) and a real change of
  // 1,462 days would be missed.
  assert.equal(sameCalendarDay('46346', '1900', '46346', '1904'), false);
  assert.equal(sameCalendarDay('46346', '1904', '46346', '1900'), false);
});

test('the time of day is not part of the day', () => {
  assert.equal(sameCalendarDay('46346.25', '1900', '46346.75', '1900'), true);
  assert.equal(sameCalendarDay('46346.25', '1900', '44884.5', '1904'), true);
  assert.equal(sameCalendarDay('46346.25', '1900', '46347.25', '1900'), false);
});

test('a file with no date system of its own counts from 1900, and a value that is not a serial is never the same day', () => {
  assert.equal(sameCalendarDay('46346', undefined, '46346', '1900'), true);
  assert.equal(sameCalendarDay('46346', undefined, '44884', '1904'), true);
  // An ISO date, as an ODS stores it, is compared as it is stored and never as a serial.
  assert.equal(sameCalendarDay('2026-12-16', undefined, '2026-12-16', undefined), false);
  assert.equal(sameCalendarDay('46346', '1900', '', '1900'), false);
  assert.equal(sameCalendarDay('46346', '1900', 'not a number', '1900'), false);
});
