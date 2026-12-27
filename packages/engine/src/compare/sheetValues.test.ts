// The values of two cells (Stage 14 Part G1, commit 3 of the brief): when two values are the same
// (14.84, 14.43, 14.44, 14.27), and the ONE function that writes a value for a card (14.82, 14.84).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CellValue } from '../model/sheet.ts';
import { sameValue, showValue, valueHash } from './sheetValues.ts';

const num = (number: number): CellValue => ({ kind: 'number', number });
const text = (t: string): CellValue => ({ kind: 'text', text: t });
const date = (stored: string): CellValue => ({ kind: 'date', stored });

const same = (a: CellValue | undefined, b: CellValue | undefined, options = {}, formulas: [boolean, boolean] = [false, false]): boolean =>
  sameValue(a, '1900', formulas[0], b, '1900', formulas[1], options);

test('14.84: two numbers are the same at 15 digits, and a number is not its text', () => {
  assert.equal(same(num(0.1 + 0.2), num(0.3)), true);
  assert.equal(same(num(1234567890123456), num(1234567890123457)), true, 'the same at 15 digits');
  assert.equal(same(num(1.5), num(1.50000000000001)), false, 'the 15th digit differs');
  assert.equal(same(num(100), num(100.0000000000001)), true);
  assert.equal(same(num(0), num(-0)), true);
  assert.equal(same(num(12), text('12')), false, 'a number and the same characters stored as a text are different');
  assert.equal(same(text('12'), text('12')), true);
  // The key the rows are lined up by agrees with the rule.
  assert.equal(valueHash(num(0.1 + 0.2), '1900', false, {}), valueHash(num(0.3), '1900', false, {}));
  assert.notEqual(valueHash(num(12), '1900', false, {}), valueHash(text('12'), '1900', false, {}));
});

test('dates are the same moment, each read in its own file\'s date system', () => {
  assert.equal(sameValue(date('46015'), '1900', false, date('44553'), '1904', false, {}), true, '2025-12-24 in both systems');
  assert.equal(sameValue(date('46015'), '1900', false, date('46015'), '1904', false, {}), false);
  assert.equal(same(date('46015.375'), date('46015.375')), true);
  assert.equal(same(date('46015.375'), date('46015.5')), false);
  assert.equal(same(date('2026-12-24'), date('2026-12-24')), true);
  assert.equal(same(date('2026-12-24'), date('2026-12-25')), false);
  // A number and a date that stores it: the same value, shown another way (the format is what changed).
  assert.equal(same(num(46015), date('46015')), true);
  assert.equal(same(date('46015'), num(46016)), false);
  assert.equal(valueHash(num(46015), '1900', false, {}), valueHash(date('46015'), '1900', false, {}));
});

test('no value on both sides is the same: no cell, a cell with only a format, an empty text', () => {
  assert.equal(same(undefined, text('')), true);
  assert.equal(same({ kind: 'empty' }, text('')), true);
  assert.equal(same(undefined, { kind: 'empty' }), true);
  assert.equal(same(undefined, num(0)), false);
  assert.equal(same(text(''), text(' ')), false, 'a space is a value');
  assert.equal(same(text(''), text(' '), { ignoreSpacing: true }), true, 'unless spacing is ignored');
});

test('14.27: the three switches act on a text cell with no formula, and on nothing else', () => {
  assert.equal(same(text('Apple'), text('apple'), { ignoreCapitals: true }), true);
  assert.equal(same(text('Apple'), text('apple')), false);
  assert.equal(same(text('a  b'), text('a b'), { ignoreSpacing: true }), true);
  assert.equal(same(text('a, b'), text('a b'), { ignorePunctuation: true }), true);
  // A text a formula gave is compared as stored.
  assert.equal(same(text('Apple'), text('apple'), { ignoreCapitals: true }, [true, true]), false);
  assert.equal(same(text('Apple'), text('apple'), { ignoreCapitals: true }, [false, true]), false);
  // Never a number, a boolean or an error.
  assert.equal(same(num(1.5), num(15), { ignorePunctuation: true }), false);
  assert.equal(same({ kind: 'error', error: '#N/A' }, { kind: 'error', error: '#n/a' }, { ignoreCapitals: true }), false);
  assert.equal(same({ kind: 'boolean', boolean: true }, { kind: 'boolean', boolean: false }, { ignoreCapitals: true }), false);
});

test('showValue: a number at 15 digits with no format', () => {
  assert.equal(showValue(num(0.1 + 0.2), undefined, '1900'), '0.3');
  assert.equal(showValue(num(1400), '#,##0.00', '1900'), '1400', 'the format is not applied');
  assert.equal(showValue(num(-0), undefined, '1900'), '0');
  assert.equal(showValue(num(1234567890123456), undefined, '1900'), '1234567890123460', 'as the formula bar of Excel writes it');
  assert.equal(showValue(num(1.5e21), undefined, '1900'), '1.5E+21');
  assert.equal(showValue(num(-12.25), undefined, '1900'), '-12.25');
});

test('14.82: a date is shown as a date, with the time only when there is one', () => {
  assert.equal(showValue(date('46015'), undefined, '1900'), '2025-12-24');
  assert.equal(showValue(date('46015.375'), undefined, '1900'), '2025-12-24 09:00');
  assert.equal(showValue(date('46015.37534722222'), undefined, '1900'), '2025-12-24 09:00:30');
  assert.equal(showValue(date('44553'), undefined, '1904'), '2025-12-24', 'the 1904 system');
  assert.equal(showValue(date('44553.5'), undefined, '1904'), '2025-12-24 12:00');
  assert.equal(showValue(date('0'), undefined, '1904'), '1904-01-01');
  // A time alone as a time.
  assert.equal(showValue(date('0.375'), undefined, '1900'), '09:00');
  assert.equal(showValue(date('0.375'), undefined, '1904'), '09:00');
  // Excel's own days below 61: day 60 is the 29 February 1900 the calendar does not have.
  assert.equal(showValue(date('1'), undefined, '1900'), '1900-01-01');
  assert.equal(showValue(date('59'), undefined, '1900'), '1900-02-28');
  assert.equal(showValue(date('60'), undefined, '1900'), '1900-02-29');
  assert.equal(showValue(date('61'), undefined, '1900'), '1900-03-01');
  // A date the file wrote out (an ODS, an XLSX cell of type "d") and a time of an ODS.
  assert.equal(showValue(date('2026-12-24'), undefined, undefined), '2026-12-24');
  assert.equal(showValue(date('2026-12-24T09:00:00'), undefined, undefined), '2026-12-24 09:00');
  assert.equal(showValue(date('2026-12-24T00:00:00'), undefined, undefined), '2026-12-24');
  assert.equal(showValue(date('PT09H30M00S'), undefined, undefined), '09:30');
  // A negative serial is no date.
  assert.equal(showValue(date('-1'), undefined, '1900'), '-1');
});

test('showValue: a boolean and an error as Excel writes them, and no value as nothing', () => {
  assert.equal(showValue({ kind: 'boolean', boolean: true }, undefined, '1900'), 'TRUE');
  assert.equal(showValue({ kind: 'boolean', boolean: false }, undefined, '1900'), 'FALSE');
  assert.equal(showValue({ kind: 'error', error: '#N/A' }, undefined, '1900'), '#N/A');
  assert.equal(showValue({ kind: 'empty' }, undefined, '1900'), '');
  assert.equal(showValue(undefined, undefined, '1900'), '');
  assert.equal(showValue(text('Hello'), '@', '1900'), 'Hello');
});
