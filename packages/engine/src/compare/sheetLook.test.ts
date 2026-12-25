// The look a cell really has (Stage 14 Part E round 5, the owner's answer of 2026-12-24, 14.56):
// the cell's format over its workbook's default look, less what the cell turns off, and whether
// two looks are the same. The readers' side of 14.56 (each workbook's default, and what a cell
// turns off) is tested in each reader's own tests, through these two functions.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellLook, sameLook } from './sheetLook.ts';
import type { CellFormat, CellValue } from '../model/sheet.ts';

const DEFAULT: CellFormat = {
  numberFormat: '0.00', bold: true, font: 'Calibri', size: 11, colour: '#FF0000',
  fill: '#FFFF00', border: 'left:thin', alignment: 'centre',
};

test("a cell with no format has its workbook's default look, and a workbook with no default gives a cell its own format (14.56)", () => {
  assert.deepEqual(cellLook(DEFAULT, undefined), DEFAULT);
  assert.deepEqual(cellLook(undefined, undefined), {});
  assert.deepEqual(cellLook(undefined, { italic: true, fill: '#00FF00' }), { italic: true, fill: '#00FF00' });
});

test("a cell's own properties are over the default, and what it turns off is gone from its look (14.56)", () => {
  assert.deepEqual(cellLook(DEFAULT, { font: 'Arial', size: 10 }), { ...DEFAULT, font: 'Arial', size: 10 });
  assert.deepEqual(cellLook(DEFAULT, { unset: ['fill', 'border'] }), {
    numberFormat: '0.00', bold: true, font: 'Calibri', size: 11, colour: '#FF0000', alignment: 'centre',
  });
  // Every property the type names can be turned off; a look names no `unset` of its own.
  assert.deepEqual(cellLook(DEFAULT, { bold: false, unset: ['numberFormat', 'font', 'size', 'colour', 'fill', 'border', 'alignment'] }), {});
  // A property the cell sets is its own, even when the cell also names it as turned off.
  assert.deepEqual(cellLook(DEFAULT, { fill: '#00FF00', unset: ['fill'] }).fill, '#00FF00');
});

test('a cell that is not bold where the default is bold is not bold, and "not bold" is the same look as not set (14.56)', () => {
  assert.equal(cellLook(DEFAULT, { bold: false }).bold, undefined);
  assert.equal(cellLook({ italic: true }, { italic: false }).italic, undefined);
  assert.equal(cellLook({ italic: true }, undefined).italic, true);
  assert.ok(sameLook({ bold: false, italic: false }, {}));
  assert.ok(!sameLook({ bold: true }, {}));
  assert.ok(!sameLook({ italic: true }, { italic: false }));
});

test('"General", in any letter case, is the same look as no number format (14.56)', () => {
  for (const code of ['General', 'general', 'GENERAL', 'GeNeRaL']) {
    assert.equal(cellLook(undefined, { numberFormat: code }).numberFormat, undefined, code);
    assert.equal(cellLook({ numberFormat: code }, undefined).numberFormat, undefined, code);
    assert.ok(sameLook({ numberFormat: code }, {}), code);
  }
  // A code that holds the word and more is a number format of its own.
  assert.ok(!sameLook({ numberFormat: 'General;-General' }, {}));
  assert.ok(!sameLook({ numberFormat: '"General"' }, {}));
});

test('two looks are the same only when each of the nine properties is the same (14.56)', () => {
  assert.ok(sameLook(DEFAULT, { ...DEFAULT }));
  const others: CellFormat = {
    numberFormat: '0', bold: false, italic: true, font: 'Arial', size: 10, colour: '#000000',
    fill: '#00FF00', border: 'left:medium', alignment: 'left',
  };
  for (const key of Object.keys(others) as (keyof CellFormat)[]) {
    const changed = { ...DEFAULT, [key]: others[key] } as CellFormat;
    assert.ok(!sameLook(DEFAULT, changed), `${key} differs`);
  }
  // A property one look has and the other has not is a difference too.
  assert.ok(!sameLook({ font: 'Arial' }, {}));
  assert.ok(!sameLook({ size: 10 }, { size: 10.5 }));
});

test('two cells in two workbooks with different defaults are compared by what they really look like (14.56)', () => {
  // The default font changes from Calibri 11 to Arial 10: an unstyled cell changes its look.
  const before: CellFormat = { font: 'Calibri', size: 11 };
  const after: CellFormat = { font: 'Arial', size: 10 };
  assert.ok(!sameLook(cellLook(before, undefined), cellLook(after, undefined)));
  // A cell that is Arial 10 in both is the same look, whichever default it differs from.
  assert.ok(sameLook(cellLook(before, { font: 'Arial', size: 10 }), cellLook(after, undefined)));
  // A cell made plain where the default is bold on yellow is not the default's look.
  const loud: CellFormat = { bold: true, fill: '#FFFF00' };
  assert.ok(!sameLook(cellLook(loud, undefined), cellLook(loud, { bold: false, unset: ['fill'] })));
  assert.deepEqual(cellLook(loud, { bold: false, unset: ['fill'] }), {});
});

test("when neither default sets anything, the looks are the cells' own formats (14.56)", () => {
  assert.ok(sameLook(cellLook(undefined, { bold: true }), cellLook(undefined, { bold: true })));
  assert.ok(!sameLook(cellLook(undefined, { bold: true }), cellLook(undefined, undefined)));
  assert.ok(sameLook(cellLook(undefined, undefined), cellLook(undefined, undefined)));
});

// ---------------------------------------------------------------------------
// "Automatic" and black are one colour (the owner's answer of 2026-12-24, 14.58): ""Automatic" (no
// colour written) and black (#000000) are the same colour for a text and for a border, because
// they look the same. A fill is not changed by this: no fill is not black."

test('a text with no colour and a black text are the same look, both ways round, and red against no colour is a change (14.58)', () => {
  assert.ok(sameLook({ font: 'Arial' }, { font: 'Arial', colour: '#000000' }));
  assert.ok(sameLook({ font: 'Arial', colour: '#000000' }, { font: 'Arial' }));
  assert.ok(sameLook({ colour: '#000000' }, {}));
  assert.ok(sameLook({}, { colour: '#000000' }));
  // Through a default: a cell that turns a black default colour off is still black to the eye.
  assert.ok(sameLook(cellLook({ colour: '#000000' }, undefined), cellLook({ colour: '#000000' }, { unset: ['colour'] })));
  assert.ok(!sameLook({ colour: '#FF0000' }, {}));
  assert.ok(!sameLook({}, { colour: '#FF0000' }));
  assert.ok(!sameLook({ colour: '#FF0000' }, { colour: '#000000' }));
  // The look itself keeps what the file says.
  assert.deepEqual(cellLook(undefined, { colour: '#000000' }), { colour: '#000000' });
});

test('a border side with no colour and the same side in black are the same look, both ways round, in each side and in each reader\'s form (14.58)', () => {
  // XLSX and XLS: each side alone.
  for (const side of ['left', 'right', 'top', 'bottom']) {
    assert.ok(sameLook({ border: `${side}:thin` }, { border: `${side}:thin#000000` }), `${side} without and with black`);
    assert.ok(sameLook({ border: `${side}:thin#000000` }, { border: `${side}:thin` }), `${side} with and without black`);
    assert.ok(!sameLook({ border: `${side}:thin` }, { border: `${side}:thin#FF0000` }), `${side} red is a change`);
    assert.ok(!sameLook({ border: `${side}:thin#FF0000` }, { border: `${side}:thin` }), `${side} red is a change the other way`);
    assert.ok(!sameLook({ border: `${side}:thin` }, { border: `${side}:medium#000000` }), `${side} another line is a change`);
  }
  assert.ok(sameLook({ border: 'left:thin right:thin#000000 top:thin bottom:thin#000000' },
    { border: 'left:thin#000000 right:thin top:thin#000000 bottom:thin' }));
  assert.ok(!sameLook({ border: 'left:thin right:thin' }, { border: 'left:thin#000000' }), 'a side the other has not');
  // ODS: one value for the four sides, and each side's own value.
  assert.ok(sameLook({ border: '0.74pt solid' }, { border: '0.74pt solid #000000' }));
  assert.ok(sameLook({ border: '0.74pt solid #000000' }, { border: '0.74pt solid' }));
  assert.ok(!sameLook({ border: '0.74pt solid' }, { border: '0.74pt solid #ff0000' }));
  const ods = (left: string, right: string, top: string, bottom: string) => ({ border: `left=${left} right=${right} top=${top} bottom=${bottom}` });
  const all = ['0.74pt solid', '0.74pt solid', '0.74pt solid', '0.74pt solid'] as const;
  for (let k = 0; k < 4; k++) {
    const black = [...all] as [string, string, string, string];
    black[k] = '0.74pt solid #000000';
    assert.ok(sameLook(ods(...black), { border: '0.74pt solid' }), `ODS side ${k} in black against no colour`);
    assert.ok(sameLook({ border: '0.74pt solid' }, ods(...black)), `ODS side ${k} the other way`);
    const red = [...all] as [string, string, string, string];
    red[k] = '0.74pt solid #FF0000';
    assert.ok(!sameLook(ods(...red), { border: '0.74pt solid' }), `ODS side ${k} in red is a change`);
  }
  assert.ok(sameLook(ods('0.74pt solid #000000', 'none', 'none', 'none'), ods('0.74pt solid', 'none', 'none', 'none')));
  // The look itself keeps what the file says.
  assert.deepEqual(cellLook(undefined, { border: 'left:thin#000000' }), { border: 'left:thin#000000' });
});

test('no fill is not a black fill (14.58)', () => {
  assert.ok(!sameLook({}, { fill: '#000000' }));
  assert.ok(!sameLook({ fill: '#000000' }, {}));
  assert.ok(sameLook({ fill: '#000000' }, { fill: '#000000' }));
});

// ---------------------------------------------------------------------------
// One number format written two ways (the owner's answer of 2026-12-24, 14.64): "Two number format
// codes that show every value the same way are the same number format. The built-in codes and a
// code with no locale tag are read in their English (United States) form, so the built-in formats
// 14 and 22 are "m/d/yyyy" and "m/d/yyyy h:mm", as Excel and LibreOffice show them. Any two codes
// that can show one value differently stay different." Every pair below was shown by LibreOffice
// 26.2 with the nine values 0, 1, -1, 0.5, 1234.5, -1234.567, 46380.75, 1E10 and "abc"
// (review-shots/s14-e-round7.md).

const same = (a: string, b: string, why: string) => {
  assert.ok(sameLook({ numberFormat: a }, { numberFormat: b }), `${why}: ${a} and ${b} are one number format`);
  assert.ok(sameLook({ numberFormat: b }, { numberFormat: a }), `${why}: ${b} and ${a} are one number format`);
};
const different = (a: string, b: string, why: string) => {
  assert.ok(!sameLook({ numberFormat: a }, { numberFormat: b }), `${why}: ${a} and ${b} stay different`);
  assert.ok(!sameLook({ numberFormat: b }, { numberFormat: a }), `${why}: ${b} and ${a} stay different`);
};

test('14.64: a text a code shows is one part however the code writes it, plain, after a backslash, in quotes or split another way', () => {
  same('d-mmm-yy', 'd\\-mmm\\-yy', 'plain and after a backslash');
  same('d-mmm-yy', 'd"-"mmm"-"yy', 'plain and in quotes');
  same('"$"#,##0.00', '\\$#,##0.00', 'in quotes and after a backslash');
  same('$#,##0.00', '"$"#,##0.00', 'plain and in quotes');
  same('"$"#,##0.00_);[Red]\\("$"#,##0.00\\)', '\\$#,##0.00_);[RED]"($"#,##0.00\\)', 'split another way (round 6, kind H)');
  same('0" kg"', '0\\ \\k\\g', 'split another way');
  // The look itself keeps what the file says.
  assert.deepEqual(cellLook(undefined, { numberFormat: 'd\\-mmm\\-yy' }), { numberFormat: 'd\\-mmm\\-yy' });
});

test('14.64: a colour name, a colour number, an elapsed time and the date and time letters are one in either letter case', () => {
  same('0.00;[Red]-0.00', '0.00;[red]-0.00', 'a colour name');
  same('0.00;[Red]-0.00', '0.00;[RED]-0.00', 'a colour name');
  same('[Blue]0', '[BLUE]0', 'a colour name');
  same('[Color5]0', '[COLOR5]0', 'a colour number');
  same('m/d/yyyy', 'M/D/YYYY', 'the date letters');
  same('h:mm:ss', 'H:MM:SS', 'the time letters');
  same('[h]:mm', '[H]:MM', 'an elapsed time');
});

test('14.64: [$-409] is no locale tag, and every other tag stays a tag', () => {
  same('[$-409]m/d/yyyy', 'm/d/yyyy', '[$-409]');
  same('[$-409]d\\-mmm', 'd-mmm', 'a tag and a backslash (round 6, kind B)');
  // LibreOffice reads no number format at all from a code that holds [$-en-US]: 46380.75 shows as
  // 46380.75, where m/d/yyyy shows 12/24/2026.
  different('[$-en-US]m/d/yyyy', 'm/d/yyyy', '[$-en-US], which LibreOffice does not read');
  different('[$-407]mmm d, yyyy', 'mmm d, yyyy', 'another locale tag');
  different('[$-F800]dddd, mmmm dd, yyyy', 'dddd, mmmm dd, yyyy', 'the system\'s long date');
  different('[$-F400]h:mm:ss AM/PM', 'h:mm:ss AM/PM', 'the system\'s time');
  different('[$-0409]m/d/yyyy', 'm/d/yyyy', 'the tag written another way, which this does not make one');
  different('[$-en-us]m/d/yyyy', 'm/d/yyyy', '[$-en-us], which LibreOffice does not read either');
});

test('14.64: two codes that can show one value differently stay different', () => {
  different('[$€-407]#,##0.00', '[$$-409]#,##0.00', 'another currency');
  different('"€"#,##0.00', '"$"#,##0.00', 'another currency');
  different('m/d/yyyy', 'mm/dd/yyyy', 'm and mm');
  different('m/d/yy', 'm/d/yyyy', 'yy and yyyy');
  different('0', '0.00', '0 and 0.00');
  different('# ?/?', '# ?\\/?', 'a fraction and a slash after a backslash');
  different('0E+0', '0E\\+0', 'an exponent and a sign after a backslash');
  different('h:mm AM/PM', 'h:mm', 'AM/PM and none');
  different('0_)', '0\\ ', '_x and a space');
  different('* 0', '\\ 0', '*x and a space');
  different('0;-0', '0', 'another number of sections');
  different('mm-dd-yy', 'm/d/yyyy', 'the old reading of format 14 and 14.64\'s');
  different('m/d/yy h:mm', 'm/d/yyyy h:mm', 'the old reading of format 22 and 14.64\'s');
  // Parts this does not make one.
  different('h:mm am/pm', 'h:mm AM/PM', 'AM/PM in another letter case');
  different('0.00e+00', '0.00E+00', 'the exponent in another letter case');
  different('0!', '0\\!', 'a character a code does not show as it is when plain');
  // (Round 8: "[$$-409]#,##0.00" and "\"$\"#,##0.00", and "m/d/yyyy" and "m\\/d\\/yyyy", are one
  // number format now; see the round 8 tests below.)
  // A code that cannot be read as its parts is compared as it is written.
  same('"abc', '"abc', 'a quote left open');
  different('"abc', 'abc', 'a quote left open');
  different('0\\', '0', 'a backslash at the end');
  different('"a""b"', '"ab"', 'two quoted texts with nothing between them');
});

test('14.64: the code LibreOffice writes for a boolean is no code only when both cells hold a boolean', () => {
  const code: CellFormat = { numberFormat: '"TRUE";"TRUE";"FALSE"' };
  const yes: CellValue = { kind: 'boolean', boolean: true };
  const one: CellValue = { kind: 'number', number: 1 };
  assert.ok(sameLook(code, {}, yes, yes));
  assert.ok(sameLook({}, code, { kind: 'boolean', boolean: false }, yes));
  // On a number it shows TRUE where no code shows 1.
  assert.ok(!sameLook(code, {}, one, one));
  assert.ok(!sameLook(code, {}, yes, one));
  assert.ok(!sameLook(code, {}));
  // Any other code stays a code on a boolean.
  assert.ok(!sameLook({ numberFormat: '"YES";"YES";"NO"' }, {}, yes, yes));
  assert.ok(sameLook(code, { numberFormat: '\\T\\R\\U\\E;\\T\\R\\U\\E;\\F\\A\\L\\S\\E' }, one, one));
});

test('14.64: an ODS data style\'s attributes LibreOffice adds when it saves change nothing when their value is what the code says', () => {
  // The six of cachedValue.ods (round 6, kind B), as the ODS reader writes them before and after LibreOffice saved the file.
  same('0.00', '0.00 {number.min-decimal-places="2"}', 'min-decimal-places of a number');
  same('0.00%', '0.00% {number.min-decimal-places="2"}', 'min-decimal-places of a percentage');
  same('0%', '0% {number.min-decimal-places="0"}', 'min-decimal-places of a percentage with no decimals');
  same('0.00E+000', '0.00E+000 {scientific-number.exponent-interval="1" scientific-number.forced-exponent-sign="true" scientific-number.min-decimal-places="2"}', 'a scientific number');
  same('# ?/?', '# ?/? {fraction.max-denominator-value="9" fraction.max-numerator-digits="1"}', 'a fraction');
  same('-$#,##0.00 {text-properties(color="#ff0000") currency-symbol.country="US" currency-symbol.language="en" map("value()>=0"→$#,##0.00 {currency-symbol.country="US" currency-symbol.language="en"})}',
    '-$#,##0.00 {text-properties(color="#ff0000") currency-symbol.country="US" currency-symbol.language="en" number.min-decimal-places="2" map("value()>=0"→$#,##0.00 {currency-symbol.country="US" currency-symbol.language="en" number.min-decimal-places="2"})}',
    'a currency with a condition');
  same('?/?', '?/? {fraction.max-denominator-value="9" fraction.max-numerator-digits="1"}', 'a fraction with no integer part');
  same('# ??/??', '# ??/?? {fraction.max-denominator-value="99" fraction.max-numerator-digits="2"}', 'a fraction of two digits');
  // A value that is not what the code says changes what is shown, and stays.
  different('0.00', '0.00 {number.min-decimal-places="1"}', 'fewer decimals always shown ("0.0#")');
  different('0.00E+00', '0.00E+00 {scientific-number.exponent-interval="3"}', 'the engineering form');
  different('0.00E+00', '0.00E+00 {scientific-number.forced-exponent-sign="false"}', 'an exponent with no sign');
  different('# ?/?', '# ?/? {fraction.max-denominator-value="5"}', 'a denominator of at most 5');
  different('# ?/4', '# ?/4 {fraction.max-denominator-value="9"}', 'a fixed denominator');
  different('# ?/?', '# ?/? {fraction.max-numerator-digits="2"}', 'a numerator of two digits');
  different('0.00', '0.00 {number.decimal-replacement=""}', 'any other attribute');
  // Round 8 (the brief's section 4): the style's own language "en" and country "US" change nothing.
  same('0.00 {number-style.country="US" number-style.language="en"}', '0.00', 'the style\'s own English (United States)');
  different('-$#,##0.00 {map("value()>=0"→$#,##0.00)}', '-$#,##0.00 {map("value()>=0"→$#,##0.0)}', 'a condition\'s own code');
  // The look itself keeps what the file says.
  assert.deepEqual(cellLook(undefined, { numberFormat: '0.00 {number.min-decimal-places="2"}' }), { numberFormat: '0.00 {number.min-decimal-places="2"}' });
});

// ---------------------------------------------------------------------------
// What 14.64 still missed (the brief of round 8, section 4). Every pair below was shown by
// LibreOffice 26.2 with the nine values in an XLSX and an XLS (review-shots/s14-e-round8.md).

test('round 8: an empty quoted text and a tag left out keep the letters or digits on their two sides apart', () => {
  // LibreOffice shows m""mm as "1212" where mmm shows "Dec", and yy[$-409]yy as "26[$-409]26".
  different('m""mm', 'mmm', 'an empty quoted text between two date letters');
  different('yy[$-409]yy', 'yyyy', 'a tag left out between two date letters');
  different('0""0', '00', 'an empty quoted text between two digit places');
  different('h[$-409]h', 'hh', 'a tag left out between two time letters');
  // Beside a text, or at the start of a section, they change nothing.
  same('m""-d', 'm-d', 'an empty quoted text beside a text');
  same('0.00;[$-409]-0.00', '0.00;-0.00', 'a tag at the start of a section');
  same('[$-409]m/d/yyyy', 'm/d/yyyy', 'a tag at the start of the code');
});

test('round 8: in a section that holds a date or time letter and no digit place, a slash is a text', () => {
  // The real file ex45698-22488.xls writes dd\/mm\/yyyy.
  same('dd\\/mm\\/yyyy', 'dd/mm/yyyy', 'after a backslash and plain');
  same('dd"/"mm"/"yyyy', 'dd/mm/yyyy', 'in quotes and plain');
  same('dd\\/mm\\/yyyy', 'dd"/"mm"/"yyyy', 'after a backslash and in quotes');
  same('m/d/yyyy', 'm\\/d\\/yyyy', 'the round 7 pair, now one number format');
  same('h/mm', 'h\\/mm', 'a time');
  same('0.00;dd/mm', '0.00;dd\\/mm', 'read section by section');
  // Everywhere else a slash stays a part.
  different('# ?/?', '# ?\\/?', 'a fraction');
  different('mm/dd/yyyy hh:mm:ss.000', 'mm\\/dd\\/yyyy hh:mm:ss.000', 'a section that also holds a digit place');
  different('dd/mm;0/0', 'dd/mm;0\\/0', 'a section of numbers after a section of dates');
  different('0/0', '0\\/0', 'no date letter');
  // AM/PM is no date letter, and its own slash is part of it.
  different('AM/PM', 'AM\\/PM', 'AM/PM alone');
});

test('round 8: [$$-409] and [$$] are the text "$", and [$X-409] and [$X] the text X', () => {
  same('[$$-409]#,##0.00', '"$"#,##0.00', 'a currency in English (United States) and the sign as a text');
  same('[$$]#,##0.00', '$#,##0.00', 'a currency with no locale and the sign plain');
  same('[$$-409]#,##0.00', '[$$]#,##0.00', 'the two forms');
  same('[$€-409]#,##0.00', '"€"#,##0.00', 'another sign in English (United States)');
  same('[$€]#,##0.00', '"€"#,##0.00', 'another sign with no locale');
  same('[$US$-409] 0', '"US$ "0', 'a sign of three characters, beside a text');
  // Any other number after the dash stays a part.
  different('[$$-0409]#,##0.00', '$#,##0.00', '409 written with a leading zero');
  different('[$€-407]#,##0.00', '"€"#,##0.00', 'German (Germany)');
  different('[$€-407]#,##0.00', '[$$-409]#,##0.00', 'another currency');
  different('[$-]0', '0', 'no sign and no number');
});

test('round 8: an ODS data style in English (United States) is one that names no language or country', () => {
  same('dd/mm/yyyy {date-style.country="US" date-style.language="en"}', 'dd/mm/yyyy', 'a date style');
  same('0.00% {percentage-style.country="US" percentage-style.language="en" number.min-decimal-places="2"}', '0.00%', 'a percentage style');
  same('BOOLEAN {boolean-style.country="US" boolean-style.language="en"}', 'BOOLEAN', 'a boolean style');
  // Any other language or country, or one of the two alone, stays a part.
  different('0.00 {number-style.country="GB" number-style.language="en"}', '0.00', 'English (United Kingdom)');
  different('0.00 {number-style.country="DE" number-style.language="de"}', '0.00', 'German (Germany)');
  different('0.00 {number-style.language="en"}', '0.00', 'the language alone');
  different('0.00 {number-style.country="US"}', '0.00', 'the country alone');
  different('0.00 {number-style.country="US" number-style.language="en" number-style.script="Latn"}', '0.00', 'with a script as well');
  // The language of a currency symbol says whose currency it is, and stays.
  different('$#,##0.00 {currency-symbol.country="US" currency-symbol.language="en"}', '$#,##0.00', 'a currency symbol\'s language');
});

test('round 8: an ODS boolean style ("BOOLEAN") is no code when both cells hold a boolean', () => {
  const yes: CellValue = { kind: 'boolean', boolean: true };
  const no: CellValue = { kind: 'boolean', boolean: false };
  const one: CellValue = { kind: 'number', number: 1 };
  assert.ok(sameLook({ numberFormat: 'BOOLEAN' }, {}, yes, yes));
  assert.ok(sameLook({}, { numberFormat: 'BOOLEAN' }, no, yes));
  assert.ok(sameLook({ numberFormat: 'BOOLEAN' }, { numberFormat: '"TRUE";"TRUE";"FALSE"' }, yes, no));
  assert.ok(sameLook({ numberFormat: 'BOOLEAN {boolean-style.country="US" boolean-style.language="en"}' }, {}, yes, yes));
  // On a number it shows TRUE where no code shows 1, and on one boolean only it stays a code.
  assert.ok(!sameLook({ numberFormat: 'BOOLEAN' }, {}, one, one));
  assert.ok(!sameLook({ numberFormat: 'BOOLEAN' }, {}, yes, one));
  assert.ok(!sameLook({ numberFormat: 'BOOLEAN' }, {}));
  // A German boolean style shows WAHR and FALSCH, and stays a code.
  assert.ok(!sameLook({ numberFormat: 'BOOLEAN {boolean-style.country="DE" boolean-style.language="de"}' }, {}, yes, yes));
});
