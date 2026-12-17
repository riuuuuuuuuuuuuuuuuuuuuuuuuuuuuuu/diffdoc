// The moment of a date cell (Stage 14 Part C round 3, the owner's answer of 2026-12-17, 14.44):
// two serials, each with its own file's date system, are the same moment or not, to the millisecond.
//
// The serials used below: 46346 is a Monday in a 1900 file, and the same moment is 44884 in a 1904
// file. A spreadsheet stores the time of day as the fraction of the day: 9:00 is 46346.375, and
// 17:00 is 46346.708333333336 (the double nearest to 46346 + 17/24), which is 44884.708333333336 in
// a 1904 file.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameMoment } from './sheetDates.ts';

test('two cells of one system are the same moment when their milliseconds are equal', () => {
  assert.equal(sameMoment('46346', '1900', '46346', '1900'), true);
  assert.equal(sameMoment('46346', '1900', '46347', '1900'), false);
  assert.equal(sameMoment('44884', '1904', '44884', '1904'), true);
  assert.equal(sameMoment('44884', '1904', '44885', '1904'), false);
});

test('(a) the same day at 9:00 and at 17:00 is not the same moment', () => {
  assert.equal(sameMoment('46346.375', '1900', '46346.708333333336', '1900'), false);
  assert.equal(sameMoment('46346.708333333336', '1900', '46346.375', '1900'), false);
  assert.equal(sameMoment('44884.375', '1904', '44884.708333333336', '1904'), false);
});

test('(b) the same moment with a time part in a 1900 file and a 1904 file is the same moment', () => {
  assert.equal(sameMoment('46346.375', '1900', '44884.375', '1904'), true);
  assert.equal(sameMoment('44884.375', '1904', '46346.375', '1900'), true);
  // Another time on the same day is a change across the two systems too.
  assert.equal(sameMoment('46346.375', '1900', '44884.708333333336', '1904'), false);
});

test('(c) a decimal that floats cannot hold exactly is the same moment in the two systems', () => {
  assert.equal(sameMoment('46346.1', '1900', '44884.1', '1904'), true);
  assert.equal(sameMoment('44884.1', '1904', '46346.1', '1900'), true);
  // The next tenth of a day is not.
  assert.equal(sameMoment('46346.1', '1900', '44884.2', '1904'), false);
});

test('(d) a difference under half a millisecond is the same moment', () => {
  // 0.000000001 of a day is 0.0864 of a millisecond.
  assert.equal(sameMoment('46346.5', '1900', '46346.500000001', '1900'), true);
  assert.equal(sameMoment('46346.5', '1900', '44884.500000001', '1904'), true);
});

test('(e) a difference of one whole millisecond is not the same moment', () => {
  // 46346.500000011576 is 46346.5 plus one millisecond (1 / 86,400,000 of a day): the finest step a
  // spreadsheet stores.
  assert.equal(sameMoment('46346.5', '1900', '46346.500000011576', '1900'), false);
  assert.equal(sameMoment('46346.5', '1900', '44884.500000011576', '1904'), false);
});

test('(f) the round-2 cases still hold', () => {
  // A different day is a change in either system.
  assert.equal(sameMoment('46346', '1900', '44885', '1904'), false);
  assert.equal(sameMoment('46347', '1900', '44884', '1904'), false);
  // The same serial in the two systems is not the same moment: without the date system a real
  // change of 1,462 days would be missed.
  assert.equal(sameMoment('46346', '1900', '46346', '1904'), false);
  assert.equal(sameMoment('46346', '1904', '46346', '1900'), false);
  // A file with no date system of its own counts from 1900.
  assert.equal(sameMoment('46346', undefined, '46346', '1900'), true);
  assert.equal(sameMoment('46346', undefined, '44884', '1904'), true);
  // An ISO date, as an ODS stores it, is compared as it is stored and never as a serial.
  assert.equal(sameMoment('2026-12-16', undefined, '2026-12-16', undefined), false);
  assert.equal(sameMoment('46346', '1900', '', '1900'), false);
  assert.equal(sameMoment('46346', '1900', 'not a number', '1900'), false);
});

test('a value too large to count in whole milliseconds is never the same moment', () => {
  // Two different values that overflow the count would both be Infinity; such a value is compared
  // as it is stored, so a change is never missed.
  assert.equal(sameMoment('1e308', '1900', '1e308', '1900'), false);
  assert.equal(sameMoment('1e308', '1900', '1.1e308', '1900'), false);
});
