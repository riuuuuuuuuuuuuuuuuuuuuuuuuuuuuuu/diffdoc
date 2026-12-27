// The ODS reader (Stage 14 Part D, docs/STAGE14_PLAN.md, the plan's Part D and section 6.2, and
// the owner's answers of 2026-12-16 and 2026-12-17): what a spreadsheet becomes in the shared
// language, the five parts it asks for, the repeats, the default cell styles of a row and a column
// (14.45), and every bound and hostile shape.
//
// The files are built by hand (fixture.ts), so the reader is tested on packages no library wrote.
// The plan's real files are not in the repository; they are read by a proof run from /tmp, whose
// output is in review-shots/s14-d/.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readOds } from './read.ts';
import { NS_ODS, ODS_TYPE, buildOds, cell, covered, row, shown } from './fixture.ts';
import { buildZip } from '../docx/fixture.ts';
import { ReadRefusal } from '../refusal.ts';
import { MESSAGES } from '../../model/messages.ts';
import { LIMITS } from '../../model/limits.ts';
import { checkFiles } from '../../intake/intake.ts';
import { cellLook, sameLook } from '../../compare/sheetLook.ts';
import type { CellFormat, SheetCell, SheetModel } from '../../model/sheet.ts';

/** The message a reader refuses with, or "read" when it reads. */
function outcome(run: () => unknown): string {
  try { run(); return 'read'; } catch (error) {
    if (error instanceof ReadRefusal) return error.refusal;
    throw error;
  }
}
const UNSAFE = MESSAGES.unsafe;
const DAMAGED = MESSAGES.damaged;

const cellOf = (model: SheetModel, sheet: number, row: number, column: number): SheetCell | undefined =>
  model.workbook.sheets[sheet]!.cells.find((cell) => cell.row === row && cell.column === column);

/** The named styles of styles.xml: a base with every property, a child that overrides two of them, and the edge cases. */
const NAMED_STYLES = '<number:number-style style:name="N2"><number:number number:decimal-places="2" number:min-integer-digits="1"/></number:number-style>'
  + '<style:style style:name="Default" style:family="table-cell"/>'
  + '<style:style style:name="Base" style:family="table-cell" style:parent-style-name="Default">'
  + '<style:table-cell-properties fo:background-color="#ffff00" fo:border="0.5pt solid #000000"/>'
  + '<style:paragraph-properties fo:text-align="center"/>'
  + '<style:text-properties fo:font-weight="bold" style:font-name="Arial" fo:font-size="12pt" fo:color="#ff0000"/>'
  + '</style:style>'
  + '<style:style style:name="Child" style:family="table-cell" style:parent-style-name="Base" style:data-style-name="N2">'
  + '<style:text-properties fo:font-weight="normal" fo:font-style="italic"/>'
  + '</style:style>'
  + '<style:style style:name="Plain" style:family="table-cell"/>'
  + '<style:style style:name="NoBorder" style:family="table-cell" style:parent-style-name="Base">'
  + '<style:table-cell-properties fo:border="none"/>'
  + '</style:style>'
  + '<style:style style:name="Sides" style:family="table-cell">'
  + '<style:table-cell-properties fo:border="1pt solid #000000" fo:border-left="none"/>'
  + '</style:style>'
  + '<style:style style:name="Loop" style:family="table-cell" style:parent-style-name="Loop2"><style:text-properties fo:font-weight="bold"/></style:style>'
  + '<style:style style:name="Loop2" style:family="table-cell" style:parent-style-name="Loop"><style:text-properties fo:font-style="italic"/></style:style>';

/** The automatic styles of content.xml: one that inherits from the named child, one that sets nothing, one that shadows a named style. */
const CONTENT_STYLES = '<style:style style:name="ce1" style:family="table-cell" style:parent-style-name="Child"><style:text-properties fo:color="#00ff00"/></style:style>'
  + '<style:style style:name="ce2" style:family="table-cell" style:parent-style-name="Default"/>'
  + '<style:style style:name="Plain" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>';

/** The styles a default cell style is tested with (14.45): two date formats and a bold. */
const DEFAULT_STYLES = '<number:date-style style:name="N3"><number:year number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:day number:style="long"/></number:date-style>'
  + '<number:date-style style:name="N4"><number:day number:style="long"/><number:text>/</number:text><number:month number:style="long"/><number:text>/</number:text><number:year/></number:date-style>'
  + '<style:style style:name="Date" style:family="table-cell" style:data-style-name="N3"/>'
  + '<style:style style:name="Day" style:family="table-cell" style:data-style-name="N4"/>'
  + '<style:style style:name="Bold" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>';
const DATE: CellFormat = { numberFormat: 'yyyy-mm-dd' };
const DAY: CellFormat = { numberFormat: 'dd/mm/yy' };
const BOLD: CellFormat = { bold: true };
/** A cell that holds a number. */
const number = (n: number) => cell(`office:value-type="float" office:value="${n}"`);
/** A cell that holds a date. */
const date = (day: string) => cell(`office:value-type="date" office:date-value="${day}"`);

// ---------------------------------------------------------------------------
// What a spreadsheet becomes

test('a small spreadsheet is read into the shared language', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES,
    contentStyles: CONTENT_STYLES,
    tables: [{
      name: 'Sales',
      rows: [
        row(cell('office:value-type="string"', shown('Total')) + cell('office:value-type="float" office:value="1400"')),
        row(cell('office:value-type="string"', shown('Ada'))
          + cell('office:value-type="boolean" office:boolean-value="true"')
          + cell('office:value-type="percentage" office:value="0.5"')),
        row(cell('table:formula="of:=SUM([.B1:.B2])" office:value-type="float" office:value="1400"')
          + cell('table:style-name="ce1" office:value-type="date" office:date-value="2026-12-16"')),
        // B4 is empty with a format (a cell); C4 is empty with no format (not a cell).
        row(cell('office:value-type="string"', shown('inline')) + cell('table:style-name="ce1"') + cell()),
      ].join(''),
    }, { name: 'Empty', rows: '' }],
  });
  const model = readOds(bytes, 'book.ods');
  assert.equal(model.kind, 'sheet');
  assert.equal(model.format, 'ods');
  assert.deepEqual(model.workbook.details, { name: 'book.ods', sizeBytes: bytes.length, format: 'ods' });
  assert.deepEqual(model.workbook.sheets.map((sheet) => [sheet.name, sheet.position]), [['Sales', 1], ['Empty', 2]]);

  const sales = model.workbook.sheets[0]!;
  assert.equal(sales.cells.length, 9);
  assert.deepEqual(sales.range, { rows: 4, columns: 3 });
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'Total' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'number', number: 1400 });
  assert.deepEqual(cellOf(model, 0, 2, 1)!.value, { kind: 'text', text: 'Ada' });
  assert.deepEqual(cellOf(model, 0, 2, 2)!.value, { kind: 'boolean', boolean: true });
  // A percentage and a currency are numbers.
  assert.deepEqual(cellOf(model, 0, 2, 3)!.value, { kind: 'number', number: 0.5 });
  // The formula is kept as the file stores it, the "of:=" prefix included, and the value beside it
  // is the one the file stored.
  assert.deepEqual(cellOf(model, 0, 3, 1)!.value, { kind: 'number', number: 1400 });
  assert.equal(cellOf(model, 0, 3, 1)!.formula, 'of:=SUM([.B1:.B2])');
  // A date is the text the file stored, never converted.
  assert.deepEqual(cellOf(model, 0, 3, 2)!.value, { kind: 'date', stored: '2026-12-16' });
  assert.deepEqual(cellOf(model, 0, 4, 1)!.value, { kind: 'text', text: 'inline' });
  assert.deepEqual(cellOf(model, 0, 4, 2)!.value, { kind: 'empty' });
  assert.equal(cellOf(model, 0, 4, 3), undefined, 'an empty cell with no format is not a cell');
  // A cell with a value and no style has no format at all.
  assert.equal(cellOf(model, 0, 1, 1)!.format, undefined);
  assert.equal(cellOf(model, 0, 1, 1)!.formula, undefined);

  // A sheet with no cell has no range.
  assert.deepEqual(model.workbook.sheets[1]!.cells, []);
  assert.equal(model.workbook.sheets[1]!.range, undefined);
});

test('the shown text of a string cell: several paragraphs are its lines, and a comment, a note or a picture is not part of it', () => {
  const bytes = buildOds({
    tables: [{
      name: 'S',
      rows: row(
        // Two paragraphs, a span, three spaces, a tab and a line break inside one of them.
        cell('office:value-type="string"', '<text:p>first line</text:p><text:p>Hello<text:span> world</text:span><text:s text:c="3"/>a<text:tab/>b<text:line-break/>c</text:p>')
        // A comment and a picture with a title sit beside the text and are not part of it.
        + cell('office:value-type="string"',
          '<office:annotation><dc:creator>Ada</dc:creator><text:p>a comment</text:p></office:annotation>'
          + '<text:p>value<draw:frame draw:name="Image 1"><svg:title>A picture</svg:title><draw:image xlink:href="Pictures/pic.jpg"><text:p/></draw:image></draw:frame></text:p>')
        // A cell that shows nothing is read from its own value.
        + cell('office:value-type="string" office:string-value="only the value"')
        // A cell with no value type that shows text is a text cell; one that shows nothing is not a cell.
        + cell('', '<text:p>typed nowhere</text:p>')
        + cell('', '<text:p/>')),
    }],
  });
  const model = readOds(bytes, 's.ods');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'first line\nHello world   a\tb\nc' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'text', text: 'value' });
  assert.deepEqual(cellOf(model, 0, 1, 3)!.value, { kind: 'text', text: 'only the value' });
  assert.deepEqual(cellOf(model, 0, 1, 4)!.value, { kind: 'text', text: 'typed nowhere' });
  assert.equal(cellOf(model, 0, 1, 5), undefined, 'a cell that shows nothing and holds nothing is not a cell');
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 1, columns: 4 });
});

test('a time is a date with the text the file stored, and an ODS has no date system', () => {
  const bytes = buildOds({
    tables: [{
      name: 'S',
      rows: row(cell('office:value-type="time" office:time-value="PT09H00M00S"')
        + cell('office:value-type="date" office:date-value="2026-12-16T09:00:00"')),
    }],
  });
  const model = readOds(bytes, 't.ods');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'date', stored: 'PT09H00M00S' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'date', stored: '2026-12-16T09:00:00' });
  // An ODS writes its dates out, so the workbook says nothing about a date system.
  assert.equal(model.workbook.dateSystem, undefined);
  assert.equal('dateSystem' in model.workbook, false);
});

test('a formula with no stored result is a cell with no value', () => {
  const bytes = buildOds({
    tables: [{ name: 'S', rows: row(cell('table:formula="of:=1+1"') + cell('table:formula="of:=NOW()" office:value-type="void"')) }],
  });
  const model = readOds(bytes, 'f.ods');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'empty' });
  assert.equal(cellOf(model, 0, 1, 1)!.formula, 'of:=1+1');
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'empty' });
  assert.equal(cellOf(model, 0, 1, 2)!.formula, 'of:=NOW()');
});

test('a boolean the file writes as a number is read as LibreOffice reads it (the real file cachedValue.ods writes 8 for TRUE)', () => {
  const of = (raw: string) => outcome(() => readOds(buildOds({
    tables: [{ name: 'S', rows: row(cell(`office:value-type="boolean" office:boolean-value="${raw}"`)) }],
  }), 'b.ods'));
  const read = (raw: string) => {
    const model = readOds(buildOds({ tables: [{ name: 'S', rows: row(cell(`office:value-type="boolean" office:boolean-value="${raw}"`)) }] }), 'b.ods');
    return cellOf(model, 0, 1, 1)!.value;
  };
  assert.deepEqual(read('true'), { kind: 'boolean', boolean: true });
  assert.deepEqual(read('false'), { kind: 'boolean', boolean: false });
  assert.deepEqual(read('1'), { kind: 'boolean', boolean: true });
  assert.deepEqual(read('0'), { kind: 'boolean', boolean: false });
  assert.deepEqual(read('8'), { kind: 'boolean', boolean: true });
  assert.equal(of('yes'), DAMAGED);
});

test('a merged range is read as one cell in its top-left corner', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES,
    contentStyles: CONTENT_STYLES,
    tables: [{
      name: 'S',
      rows: row(cell('table:number-rows-spanned="2" table:number-columns-spanned="2" office:value-type="string"', shown('Title'))
        + covered('table:style-name="ce1"') + cell('office:value-type="float" office:value="7"'))
        + row(covered('table:style-name="ce1"') + covered('table:style-name="ce1"')),
    }],
  });
  const model = readOds(bytes, 'm.ods');
  // A1 is the corner and stays; B1, A2 and B2 are covered by the range and are not cells of the model.
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column]), [[1, 1], [1, 3]]);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'Title' });
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 1, columns: 3 });
});

// ---------------------------------------------------------------------------
// The styles

test("the cell's style is resolved through its parents, once: every cell of a style shares one format object", () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES,
    contentStyles: CONTENT_STYLES,
    tables: [{
      name: 'S',
      rows: row(
        cell('table:style-name="ce1" office:value-type="float" office:value="1"')
        + cell('table:style-name="ce1" office:value-type="float" office:value="2"')
        + cell('table:style-name="ce2" office:value-type="float" office:value="3"')
        + cell('table:style-name="Plain" office:value-type="float" office:value="4"')
        + cell('table:style-name="NoBorder" office:value-type="float" office:value="5"')
        + cell('table:style-name="Sides" office:value-type="float" office:value="6"')
        + cell('table:style-name="Loop" office:value-type="float" office:value="7"')
        + cell('table:style-name="nowhere" office:value-type="float" office:value="8"')
        + cell('office:value-type="float" office:value="9"')),
    }],
  });
  const model = readOds(bytes, 's.ods');
  // The child overrides the base's bold; the automatic style overrides the colour; the rest is
  // the base's. The number format comes from the data style the child names. "Not bold" is the
  // same as not set, for the default is not bold (14.56), so the child's bold is not written.
  const expected: CellFormat = {
    numberFormat: '0.00', italic: true, font: 'Arial', size: 12, colour: '#00FF00',
    fill: '#FFFF00', border: '0.5pt solid #000000', alignment: 'centre',
  };
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, expected);
  assert.equal(cellOf(model, 0, 1, 1)!.format, cellOf(model, 0, 1, 2)!.format, 'one format object for one style');
  // A style that sets nothing, with its parent, is no format: the cell has none.
  assert.equal(cellOf(model, 0, 1, 3)!.format, undefined);
  // An automatic style of content.xml is read after the named styles, so it is the one a cell
  // that names the same style gets.
  assert.deepEqual(cellOf(model, 0, 1, 4)!.format, { bold: true });
  // A style that sets the border to none has no border, whatever its parent says.
  assert.deepEqual(cellOf(model, 0, 1, 5)!.format, { bold: true, font: 'Arial', size: 12, colour: '#FF0000', fill: '#FFFF00', alignment: 'centre' });
  // A side overrides the one value for all four sides.
  assert.deepEqual(cellOf(model, 0, 1, 6)!.format, { border: 'left=none right=1pt solid #000000 top=1pt solid #000000 bottom=1pt solid #000000' });
  // Two styles that name each other as parent are read as far as they can be followed.
  assert.deepEqual(cellOf(model, 0, 1, 7)!.format, { bold: true, italic: true });
  // A style the file does not hold, and no style at all, are no format.
  assert.equal(cellOf(model, 0, 1, 8)!.format, undefined);
  assert.equal(cellOf(model, 0, 1, 9)!.format, undefined);
});

test('the number format is the data style the style names, written as the code it stands for', () => {
  const dataStyle = (name: string, inner: string, root = 'number:number-style') => `<${root} style:name="${name}">${inner}</${root}>`;
  const styles = [
    dataStyle('plain', '<number:number number:min-integer-digits="1"/>'),
    dataStyle('two', '<number:number number:decimal-places="2" number:min-integer-digits="1"/>'),
    dataStyle('grouped', '<number:number number:decimal-places="2" number:min-integer-digits="1" number:grouping="true"/>'),
    dataStyle('percent', '<number:number number:decimal-places="2" number:min-integer-digits="1"/><number:text>%</number:text>', 'number:percentage-style'),
    dataStyle('money', '<number:currency-symbol number:language="en" number:country="US">$</number:currency-symbol><number:number number:decimal-places="2" number:min-integer-digits="1" number:grouping="true"/>', 'number:currency-style'),
    dataStyle('us', '<number:month/><number:text>/</number:text><number:day/><number:text>/</number:text><number:year/>', 'number:date-style'),
    dataStyle('iso', '<number:year number:style="long"/><number:text>-</number:text><number:month number:style="long"/><number:text>-</number:text><number:day number:style="long"/>', 'number:date-style'),
    dataStyle('named', '<number:day number:style="long"/><number:text>-</number:text><number:month number:textual="true"/><number:text>-</number:text><number:year/>', 'number:date-style'),
    dataStyle('clock', '<number:hours number:style="long"/><number:text>:</number:text><number:minutes number:style="long"/>', 'number:time-style'),
    dataStyle('elapsed', '<number:hours/><number:text>:</number:text><number:minutes number:style="long"/><number:text>:</number:text><number:seconds number:style="long"/>', 'number:time-style').replace('<number:time-style ', '<number:time-style number:truncate-on-overflow="false" '),
    dataStyle('science', '<number:scientific-number number:decimal-places="2" number:min-integer-digits="1" number:min-exponent-digits="3"/>'),
    dataStyle('halves', '<number:fraction number:min-integer-digits="0" number:min-numerator-digits="1" number:min-denominator-digits="1"/>'),
    dataStyle('thirds', '<number:fraction number:min-integer-digits="1" number:denominator-value="3"/>'),
    dataStyle('yesno', '<number:boolean/>', 'number:boolean-style'),
    dataStyle('words', '<number:text-content/>', 'number:text-style'),
    // A literal that could be read as part of the code is quoted, so it is never the month.
    dataStyle('quoted', '<number:text>m</number:text><number:number number:min-integer-digits="1"/>'),
    // A condition names another data style, which is written with its own code.
    dataStyle('plus', '<number:number number:decimal-places="0" number:min-integer-digits="1"/>'),
    dataStyle('minus', '<number:text>-</number:text><number:number number:decimal-places="0" number:min-integer-digits="1"/><style:map style:condition="value()&gt;=0" style:apply-style-name="plus"/>'),
    // What the code has no word for is written down, so nothing the file says is lost.
    dataStyle('scaled', '<number:number number:min-integer-digits="1" number:display-factor="1000"/>'),
    dataStyle('filled', '<loext:fill-character xmlns:loext="urn:example">_</loext:fill-character><number:number number:min-integer-digits="1"/>'),
    dataStyle('empty', ''),
  ].join('');
  const names = ['plain', 'two', 'grouped', 'percent', 'money', 'us', 'iso', 'named', 'clock', 'elapsed', 'science', 'halves', 'thirds',
    'yesno', 'words', 'quoted', 'minus', 'scaled', 'filled', 'empty', 'nowhere'];
  const bytes = buildOds({
    contentStyles: styles + names.map((name, k) => `<style:style style:name="c${k}" style:family="table-cell" style:data-style-name="${name}"/>`).join(''),
    tables: [{ name: 'S', rows: row(names.map((_, k) => cell(`table:style-name="c${k}" office:value-type="float" office:value="1"`)).join('')) }],
  });
  const model = readOds(bytes, 'n.ods');
  const formatOf = (k: number) => cellOf(model, 0, 1, k + 1)!.format?.numberFormat;
  const expected: readonly (string | undefined)[] = [
    '0', '0.00', '#,##0.00', '0.00%', '$#,##0.00 {currency-symbol.country="US" currency-symbol.language="en"}',
    'm/d/yy', 'yyyy-mm-dd', 'dd-mmm-yy', 'hh:mm', '[h]:mm:ss', '0.00E+000', '# ?/?', '0 ?/3', 'BOOLEAN', '@',
    // A condition names the style it applies, written with that style's own code.
    '"m"0', '-0 {map("value()>=0"→0)}', '0 {number.display-factor="1000"}', '0 {fill-character()="_"}', undefined, undefined,
  ];
  expected.forEach((text, k) => assert.equal(formatOf(k), text, `data style ${names[k]}`));
  // A data style that says nothing sets no number format, and one the file does not hold sets none either.
  assert.equal(cellOf(model, 0, 1, 20)!.format, undefined);
  assert.equal(cellOf(model, 0, 1, 21)!.format, undefined);
});

// ---------------------------------------------------------------------------
// The default cell styles (the owner's answer of 2026-12-17, 14.45)

test('14.45 (a): a cell that holds a value in a column whose default cell style is a date is read with that format, and an empty cell is not a cell', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    tables: [{
      name: 'S',
      rows: '<table:table-column table:default-cell-style-name="Date"/>'
        + '<table:table-column table:number-columns-repeated="2" table:default-cell-style-name="Bold"/>'
        // An empty name names none, as LibreOffice reads it.
        + '<table:table-column table:default-cell-style-name=""/>'
        + row(date('2026-12-16') + number(1) + cell() + number(4))
        + row(date('2026-12-17') + number(2) + number(3) + number(5)),
    }],
  });
  const model = readOds(bytes, 'a.ods');
  // A1 and A2 name no style: they take the default of column A. B and C take the default of the
  // two columns that name Bold; D names none.
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, DATE);
  assert.deepEqual(cellOf(model, 0, 2, 1)!.format, DATE);
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, BOLD);
  assert.deepEqual(cellOf(model, 0, 2, 2)!.format, BOLD);
  assert.deepEqual(cellOf(model, 0, 2, 3)!.format, BOLD);
  assert.equal(cellOf(model, 0, 1, 4)!.format, undefined);
  assert.equal(cellOf(model, 0, 2, 4)!.format, undefined);
  // The values are the file's own.
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'date', stored: '2026-12-16' });
  // C1 is empty: a column default never makes an empty cell a cell.
  assert.equal(cellOf(model, 0, 1, 3), undefined);
  assert.equal(model.workbook.sheets[0]!.cells.length, 7);
  // Every cell that takes one default shares one format object.
  assert.equal(cellOf(model, 0, 1, 1)!.format, cellOf(model, 0, 2, 1)!.format);
});

test('14.45 (b): a cell that holds a value in a row whose default cell style is bold is read with that format, and an empty cell is not a cell', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    tables: [{
      name: 'S',
      rows: '<table:table-row table:default-cell-style-name="Bold">' + number(1) + number(2) + cell() + '</table:table-row>'
        + '<table:table-row>' + number(3) + '</table:table-row>'
        + '<table:table-row table:default-cell-style-name="Date" table:number-rows-repeated="2">' + date('2026-12-16') + '</table:table-row>',
    }],
  });
  const model = readOds(bytes, 'b.ods');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, BOLD);
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, BOLD);
  // C1 is empty: a row default never makes an empty cell a cell.
  assert.equal(cellOf(model, 0, 1, 3), undefined);
  // A row that names none gives its cells none.
  assert.equal(cellOf(model, 0, 2, 1)!.format, undefined);
  // A repeated row gives every row of it the row's default.
  assert.deepEqual(cellOf(model, 0, 3, 1)!.format, DATE);
  assert.deepEqual(cellOf(model, 0, 4, 1)!.format, DATE);
  assert.equal(model.workbook.sheets[0]!.cells.length, 5);
});

test('14.45 (c): a cell that names a style of its own keeps it, whatever its row and its column name', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    contentStyles: CONTENT_STYLES,
    tables: [{
      name: 'S',
      rows: '<table:table-column table:default-cell-style-name="Date"/>'
        + '<table:table-column table:default-cell-style-name="Bold"/>'
        + '<table:table-row table:default-cell-style-name="Bold">'
        + cell('table:style-name="Base" office:value-type="float" office:value="1"')
        // A style of its own that sets nothing: no format at all, not the row's and not the column's.
        + cell('table:style-name="Default" office:value-type="float" office:value="2"')
        + number(3)
        + '</table:table-row>'
        + row(number(4) + number(5)),
    }],
  });
  const model = readOds(bytes, 'c.ods');
  // A1 names the base style: the base's own format, with nothing of the row's bold or the column's date.
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, {
    bold: true, font: 'Arial', size: 12, colour: '#FF0000', fill: '#FFFF00', border: '0.5pt solid #000000', alignment: 'centre',
  });
  assert.equal(cellOf(model, 0, 1, 2)!.format, undefined);
  // B1 and A2 name none: the row's default in row 1, the column's in row 2.
  assert.deepEqual(cellOf(model, 0, 1, 3)!.format, BOLD);
  assert.deepEqual(cellOf(model, 0, 2, 1)!.format, DATE);
  assert.deepEqual(cellOf(model, 0, 2, 2)!.format, BOLD);
});

test('14.45 (d): a column default over the trailing 1,048,576-row empty run is read quickly, with the same cells as without it', () => {
  // The sheet a real file holds: a date in column A, a number in the last column (XFD, column
  // 16,384), and the empty row LibreOffice writes for the whole sheet height.
  const sheet = (defaultStyle: string | undefined) => buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    tables: [{
      name: 'S',
      rows: `<table:table-column table:number-columns-repeated="16384"${defaultStyle === undefined ? '' : ` table:default-cell-style-name="${defaultStyle}"`}/>`
        + row(date('2026-12-16') + cell('table:number-columns-repeated="16382"') + number(1))
        + row(date('2026-12-17') + cell('table:number-columns-repeated="16382"') + number(2))
        + row(cell('table:number-columns-repeated="16384"'), 1048576),
    }],
  });
  const places: [number, number][] = [[1, 1], [1, 16384], [2, 1], [2, 16384]];
  const plain = readOds(sheet(undefined), 'plain.ods');
  assert.deepEqual(plain.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column]), places);
  assert.equal(plain.workbook.sheets[0]!.cells.length, 4);
  const started = performance.now();
  const styled = readOds(sheet('Date'), 'styled.ods');
  const elapsed = performance.now() - started;
  // The same cells: the default is never applied to an empty cell, so the trailing run stays empty.
  assert.deepEqual(styled.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column]), places);
  assert.equal(styled.workbook.sheets[0]!.cells.length, 4);
  assert.deepEqual(styled.workbook.sheets[0]!.range, { rows: 2, columns: 16384 });
  for (const [r, c] of places) {
    assert.equal(cellOf(plain, 0, r, c)!.format, undefined);
    assert.deepEqual(cellOf(styled, 0, r, c)!.format, DATE, `cell ${r},${c}`);
  }
  assert.ok(elapsed < 5_000, `the sheet with a default was read in ${elapsed.toFixed(1)} ms`);
});

test('14.45 (e): a whole-column format change gives every value cell of the column the new format', () => {
  // The two files of the real proof: the same ten dates, column A formatted one way in the old
  // file and another way in the new one.
  const sheet = (defaultStyle: string) => buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    tables: [{
      name: 'S',
      rows: `<table:table-column table:default-cell-style-name="${defaultStyle}"/>`
        + Array.from({ length: 10 }, () => row(date('2026-12-16'))).join(''),
    }],
  });
  const oldModel = readOds(sheet('Date'), 'old.ods');
  const newModel = readOds(sheet('Day'), 'new.ods');
  assert.equal(oldModel.workbook.sheets[0]!.cells.length, 10);
  assert.equal(newModel.workbook.sheets[0]!.cells.length, 10);
  for (let r = 1; r <= 10; r++) {
    assert.deepEqual(cellOf(oldModel, 0, r, 1)!.value, { kind: 'date', stored: '2026-12-16' });
    assert.deepEqual(cellOf(newModel, 0, r, 1)!.value, { kind: 'date', stored: '2026-12-16' });
    assert.deepEqual(cellOf(oldModel, 0, r, 1)!.format, DATE, `old row ${r}`);
    assert.deepEqual(cellOf(newModel, 0, r, 1)!.format, DAY, `new row ${r}`);
  }
});

test('14.45 (f): a column default that covers a billion columns is never expanded: the far cell takes its own column default', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    tables: [{
      name: 'S',
      rows: '<table:table-column table:number-columns-repeated="16384" table:default-cell-style-name="Date"/>'
        + '<table:table-column table:number-columns-repeated="1073741824" table:default-cell-style-name="Bold"/>'
        + row(cell('table:number-columns-repeated="16384"') + number(1))
        + row(date('2026-12-16')),
    }],
  });
  const before = process.memoryUsage().heapUsed;
  const started = performance.now();
  const model = readOds(bytes, 'far.ods');
  const elapsed = performance.now() - started;
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column]), [[1, 16385], [2, 1]]);
  assert.deepEqual(cellOf(model, 0, 1, 16385)!.format, BOLD);
  assert.deepEqual(cellOf(model, 0, 2, 1)!.format, DATE);
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 2, columns: 16385 });
  assert.ok(elapsed < 5_000, `the file was read in ${elapsed.toFixed(1)} ms`);
  const grown = (process.memoryUsage().heapUsed - before) / 1_048_576;
  assert.ok(grown < 32, `the heap grew by ${grown.toFixed(1)} MB`);
});

test('14.45 (g): when the row and the column both name a default cell style, the cell takes the row\'s, even when the row\'s style sets nothing', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    tables: [{
      name: 'S',
      rows: '<table:table-column table:default-cell-style-name="Date"/>'
        + '<table:table-column table:default-cell-style-name="Bold"/>'
        + '<table:table-row table:default-cell-style-name="Bold">' + number(1) + number(2) + '</table:table-row>'
        // A row default that sets nothing is still a default: the column's is ignored.
        + '<table:table-row table:default-cell-style-name="Default">' + number(3) + number(4) + '</table:table-row>'
        + row(number(5) + number(6)),
    }],
  });
  const model = readOds(bytes, 'g.ods');
  // A1: the row names Bold and the column names Date; the row's wins.
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, BOLD);
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, BOLD);
  assert.equal(cellOf(model, 0, 2, 1)!.format, undefined);
  assert.equal(cellOf(model, 0, 2, 2)!.format, undefined);
  // Row 3 names none: the columns' own defaults.
  assert.deepEqual(cellOf(model, 0, 3, 1)!.format, DATE);
  assert.deepEqual(cellOf(model, 0, 3, 2)!.format, BOLD);
});

test('14.45 (h): a column default is read in the column wrappers, and a column written anywhere else is not a column of the sheet', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    tables: [{
      name: 'S',
      rows: '<table:table-header-columns><table:table-column table:default-cell-style-name="Date"/></table:table-header-columns>'
        + '<table:table-columns><table:table-column table:default-cell-style-name="Bold"/></table:table-columns>'
        + '<table:table-column-group><table:table-column table:default-cell-style-name="Day"/></table:table-column-group>'
        + row(number(1) + number(2) + number(3))
        // A column written inside a row, and one inside a table that sits in a cell, are not columns of the sheet.
        + row('<table:table-column table:default-cell-style-name="Bold"/>' + number(4)
          + cell('', '<table:table table:name="Inside"><table:table-column table:default-cell-style-name="Bold"/><table:table-row>' + number(5) + '</table:table-row></table:table>')),
    }],
  });
  const model = readOds(bytes, 'h.ods');
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, DATE);
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, BOLD);
  assert.deepEqual(cellOf(model, 0, 1, 3)!.format, DAY);
  // A2 is in column A, whose default is the header column's Date, not the Bold of the column written in the row.
  assert.deepEqual(cellOf(model, 0, 2, 1)!.format, DATE);
  // B2 holds a table and no text: it is not a cell, and the table inside it is not a sheet.
  assert.equal(cellOf(model, 0, 2, 2), undefined);
  assert.deepEqual(model.workbook.sheets.map((sheet) => [sheet.name, sheet.cells.length]), [['S', 4]]);
});

test('14.45 (i): a cell repeated across columns takes each column\'s own default', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    tables: [{
      name: 'S',
      rows: '<table:table-column table:default-cell-style-name="Date"/>'
        + '<table:table-column table:default-cell-style-name="Bold"/>'
        + '<table:table-column table:default-cell-style-name="Day"/>'
        + row(cell('table:number-columns-repeated="3" office:value-type="float" office:value="1"')),
    }],
  });
  const model = readOds(bytes, 'i.ods');
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column]), [[1, 1], [1, 2], [1, 3]]);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, DATE);
  assert.deepEqual(cellOf(model, 0, 1, 2)!.format, BOLD);
  assert.deepEqual(cellOf(model, 0, 1, 3)!.format, DAY);
});

test('14.45 (j): a column repeat that is not a whole number of at least 1 is damaged', () => {
  const of = (columns: string) => outcome(() => readOds(buildOds({
    namedStyles: NAMED_STYLES + DEFAULT_STYLES,
    tables: [{ name: 'S', rows: columns + row(number(1)) }],
  }), 'j.ods'));
  assert.equal(of('<table:table-column table:number-columns-repeated="0"/>'), DAMAGED);
  assert.equal(of('<table:table-column table:number-columns-repeated="many"/>'), DAMAGED);
  assert.equal(of('<table:table-column table:number-columns-repeated="-1"/>'), DAMAGED);
  assert.equal(of('<table:table-column table:number-columns-repeated="2"/>'), 'read');
});

// ---------------------------------------------------------------------------
// The data area (the owner's answer of 2026-12-18, 14.48)

const YELLOW = '<style:style style:name="Yellow" style:family="table-cell"><style:table-cell-properties fo:background-color="#ffff00"/></style:style>';
const GREEN = '<style:style style:name="Green" style:family="table-cell"><style:table-cell-properties fo:background-color="#ccffcc"/></style:style>';

test('14.48 (a): a sheet coloured as a whole is read: the cells of the data area only, each with the fill (the shape of the real 4.ods)', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES + GREEN,
    tables: [{
      name: 'S',
      rows: '<table:table-column table:number-columns-repeated="4" table:default-cell-style-name="Green"/>'
        + '<table:table-column table:number-columns-repeated="16380"/>'
        + [1, 2, 3, 4].map((r) => row([1, 2, 3, 4].map((c) => number(r * 4 + c)).join('')
          + cell('table:style-name="Green" table:number-columns-repeated="16380"'))).join('')
        + row(cell('table:number-columns-repeated="4"') + cell('table:style-name="Green" table:number-columns-repeated="16380"'), 1048571)
        + row(cell('table:number-columns-repeated="4"') + cell('table:style-name="Green" table:number-columns-repeated="16380"')),
    }],
  });
  const model = readOds(bytes, 'a.ods');
  const sheet = model.workbook.sheets[0]!;
  // Sixteen cells with a value, A1 to D4, and nothing else: the 16,380 coloured empty cells of
  // every row are beyond the last column that holds a value.
  assert.equal(sheet.cells.length, 16);
  assert.deepEqual(sheet.range, { rows: 4, columns: 4 });
  for (const kept of sheet.cells) assert.deepEqual(kept.format, { fill: '#CCFFCC' }, `cell ${kept.row},${kept.column}`);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'number', number: 5 });
});

test('14.48 (b): a row filled to the last column is read: its five cells, not the 16,379 empty ones beyond the data area (the shape of the real 3.ods)', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES,
    contentStyles: YELLOW,
    tables: [{
      name: 'S',
      rows: '<table:table-column table:number-columns-repeated="5" table:default-cell-style-name="Default"/>'
        + '<table:table-column table:number-columns-repeated="16379"/>'
        + row(cell('table:number-columns-repeated="5"') + cell('table:style-name="Default" table:number-columns-repeated="16379"'), 2)
        + row([10, 20, 30, 40, 50].map((v) => cell(`table:style-name="Yellow" office:value-type="float" office:value="${v}"`)).join('')
          + cell('table:style-name="Yellow" table:number-columns-repeated="16379"')),
    }],
  });
  const model = readOds(bytes, 'b.ods');
  const sheet = model.workbook.sheets[0]!;
  assert.equal(sheet.cells.length, 5);
  assert.deepEqual(sheet.cells.map((kept) => [kept.row, kept.column]), [[3, 1], [3, 2], [3, 3], [3, 4], [3, 5]]);
  assert.deepEqual(sheet.range, { rows: 3, columns: 5 });
  for (const kept of sheet.cells) assert.deepEqual(kept.format, { fill: '#FFFF00' }, `cell ${kept.row},${kept.column}`);
});

test('14.48 (c): a formatted empty cell inside the data area is still a cell, with its format', () => {
  const bytes = buildOds({
    contentStyles: YELLOW,
    tables: [{
      name: 'S',
      rows: row(number(1))                                  // A1
        + row(cell() + cell('table:style-name="Yellow"'))    // B2: empty and coloured
        + row(cell() + cell() + number(3)),                  // C3
    }],
  });
  const model = readOds(bytes, 'c.ods');
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((kept) => [kept.row, kept.column]), [[1, 1], [2, 2], [3, 3]]);
  assert.deepEqual(cellOf(model, 0, 2, 2)!.value, { kind: 'empty' });
  assert.deepEqual(cellOf(model, 0, 2, 2)!.format, { fill: '#FFFF00' });
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 3, columns: 3 });
});

test('14.48 (d): a formatted empty cell one row below or one column right of the data area is dropped', () => {
  const bytes = buildOds({
    contentStyles: YELLOW,
    tables: [{
      name: 'S',
      rows: row(number(1))                                                        // A1
        + row(cell() + cell('table:style-name="Yellow"'))                         // B2: inside
        + row(cell() + cell() + number(3) + cell('table:style-name="Yellow"'))    // C3, and D3: one column right
        + row(cell('table:style-name="Yellow" table:number-columns-repeated="4"')),  // row 4: one row below
    }],
  });
  const model = readOds(bytes, 'd.ods');
  // The data area is A1 to C3.
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((kept) => [kept.row, kept.column]), [[1, 1], [2, 2], [3, 3]]);
  assert.equal(cellOf(model, 0, 3, 4), undefined);
  assert.equal(cellOf(model, 0, 4, 1), undefined);
  assert.equal(cellOf(model, 0, 4, 4), undefined);
});

test('14.48 (e): a sheet with formatted cells and no value at all holds no cell', () => {
  const bytes = buildOds({
    contentStyles: YELLOW,
    tables: [
      { name: 'Coloured', rows: row(cell('table:style-name="Yellow" table:number-columns-repeated="16384"'), 1048576) },
      { name: 'Few', rows: row(cell('table:style-name="Yellow"') + cell('table:style-name="Yellow"')) },
    ],
  });
  const model = readOds(bytes, 'e.ods');
  assert.deepEqual(model.workbook.sheets.map((sheet) => [sheet.name, sheet.cells.length, sheet.range]), [
    ['Coloured', 0, undefined], ['Few', 0, undefined],
  ]);
});

test('14.48 (f): a bomb of formatted empty cells inside a big data area is still refused with the cell message, and nothing is kept', () => {
  const before = process.memoryUsage().heapUsed;
  const bytes = buildOds({
    contentStyles: YELLOW,
    tables: [{
      name: 'Bomb',
      rows: row(number(1) + cell('table:style-name="Yellow" table:number-columns-repeated="16383"'))
        + row(cell('table:style-name="Yellow" table:number-columns-repeated="16384"'), 1048574)
        + row(cell('table:number-columns-repeated="16383"') + number(1)),
    }],
  });
  const parts: string[] = [];
  const started = performance.now();
  const message = outcome(() => readOds(bytes, 'f.ods', (part) => parts.push(part)));
  const elapsed = performance.now() - started;
  // A1 and XFD1048576 hold values, so the data area is the whole sheet and every coloured cell is
  // inside it: 16,384 in the first row, 16,384 in each of the 1,048,574 rows between, and one value
  // in the last.
  const cells = 16384 + 1048574 * 16384 + 1;
  assert.equal(message, MESSAGES.spreadsheetTooManyCells(cells, LIMITS.fileCells));
  // The properties are read after the count, so a refused file never unpacks meta.xml.
  assert.deepEqual(parts, ['META-INF/manifest.xml', 'mimetype', 'styles.xml', 'content.xml']);
  assert.ok(elapsed < 5_000, `the bomb was answered in ${elapsed.toFixed(1)} ms`);
  const grown = (process.memoryUsage().heapUsed - before) / 1_048_576;
  assert.ok(grown < 32, `the heap grew by ${grown.toFixed(1)} MB`);
});

// ---------------------------------------------------------------------------
// The repeats

test('the repeats are counted, and never expanded for empty cells', () => {
  const bytes = buildOds({
    namedStyles: NAMED_STYLES,
    contentStyles: CONTENT_STYLES,
    tables: [{
      name: 'S',
      rows: [
        // A cell with a value, three columns wide; an empty one, a million columns wide, in the
        // middle of the row: the next cell is a million columns further on.
        row(cell('table:number-columns-repeated="3" office:value-type="float" office:value="1"')
          + cell('table:number-columns-repeated="1000000"')
          + cell('office:value-type="string"', shown('far right'))),
        // A row with a value, twice over: two rows of the same two cells.
        row(cell('table:number-columns-repeated="2" office:value-type="float" office:value="2"'), 2),
        // An empty row, a million rows high, in the middle: the next row with a cell is a million rows further down.
        row(cell('table:number-columns-repeated="5"'), 1000000),
        row(cell('office:value-type="string"', shown('far down'))),
        // An empty cell with a format is a cell only inside the data area (14.48): this row is one
        // row below the last row that holds a value, so its three cells, and the two covered ones,
        // are dropped like the trailing run.
        row(cell('table:style-name="Plain" table:number-columns-repeated="3"') + covered('table:style-name="Plain" table:number-columns-repeated="2"')),
        // The trailing run of empty rows LibreOffice writes: dropped, so it does not count and does
        // not move the range.
        row(cell('table:number-columns-repeated="1024"'), 1048576),
      ].join(''),
    }],
  });
  const model = readOds(bytes, 'r.ods');
  const cells = model.workbook.sheets[0]!.cells;
  assert.deepEqual(cells.map((cell) => [cell.row, cell.column]), [
    [1, 1], [1, 2], [1, 3], [1, 1000004],
    [2, 1], [2, 2], [3, 1], [3, 2],
    [1000004, 1],
  ]);
  assert.deepEqual(cellOf(model, 0, 1, 1000004)!.value, { kind: 'text', text: 'far right' });
  assert.deepEqual(cellOf(model, 0, 1000004, 1)!.value, { kind: 'text', text: 'far down' });
  // The three cells with a format and no value are outside the data area: they are not cells.
  assert.equal(cellOf(model, 0, 1000005, 1), undefined);
  assert.equal(cellOf(model, 0, 1000005, 2), undefined);
  assert.equal(cellOf(model, 0, 1000005, 3), undefined);
  assert.equal(cells.length, 9);
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 1000004, columns: 1000004 });
});

/** The repeat bomb of the plan's appendix A.8: one row 1,048,576 rows high, a cell 1,024 columns wide and an empty one 16,383 wide. */
function repeatBomb(withValue: boolean): Uint8Array {
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS_ODS} office:version="1.2">`
    + '<office:body><office:spreadsheet><table:table table:name="Bomb">'
    + `<table:table-row table:number-rows-repeated="1048576">${withValue ? '<table:table-cell table:number-columns-repeated="1024" office:value-type="float" office:value="1"/>' : ''}`
    + '<table:table-cell table:number-columns-repeated="16383"/></table:table-row>'
    + '</table:table></office:spreadsheet></office:body></office:document-content>';
  return buildZip([{ name: 'mimetype', data: ODS_TYPE, method: 0 }, { name: 'content.xml', data: content }]);
}

test('the repeat bomb is answered in milliseconds, with no growth of memory', () => {
  const before = process.memoryUsage().heapUsed;
  // The plan's file: the row holds a value 1,024 columns wide, so the sheet holds
  // 1,048,576 x 1,024 cells with a value. The count that runs before anything is kept refuses it.
  const started = performance.now();
  const message = outcome(() => readOds(repeatBomb(true), 'bomb.ods'));
  const elapsed = performance.now() - started;
  const cells = 1048576 * 1024;
  assert.equal(message, MESSAGES.spreadsheetTooManyCells(cells, LIMITS.fileCells));
  assert.equal(message, `This spreadsheet has ${cells.toLocaleString('en-US')} cells. DiffDoc compares spreadsheets up to ${LIMITS.fileCells.toLocaleString('en-US')} cells.`);
  assert.ok(elapsed < 5_000, `the bomb was answered in ${elapsed.toFixed(1)} ms`);
  // The same shape with empty cells, which is what the three real LibreOffice files write: read,
  // with no cell, in milliseconds.
  const empty = readOds(repeatBomb(false), 'empty.ods');
  assert.deepEqual(empty.workbook.sheets.map((sheet) => [sheet.name, sheet.cells.length, sheet.range]), [['Bomb', 0, undefined]]);
  const grown = (process.memoryUsage().heapUsed - before) / 1_048_576;
  assert.ok(grown < 32, `the heap grew by ${grown.toFixed(1)} MB`);
});

test('a content part bigger than half the unpacked limit is read: each walk over the parts has its own package', () => {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    // A content part of about 5 MB: the reader walks it twice (the count, then the cells).
    const big = 'x'.repeat(250_000);
    const bytes = buildOds({
      tables: [{ name: 'S', rows: Array.from({ length: 20 }, (_, k) => row(cell('office:value-type="string"', shown(`${k} ${big}`)))).join('') }],
    });
    assert.equal(outcome(() => readOds(bytes, 'big.ods')), 'read');
    // With the limit at 8 MB, one walk (5 MB) is inside it and the two walks together (10 MB)
    // would not be: the file is read, because the bound of the package reader is on one walk.
    limits.zipUnpackedBytes = 8_000_000;
    assert.equal(outcome(() => readOds(bytes, 'big.ods')), 'read');
    // A part over the limit of one walk is still refused, from the file list, before anything is unpacked.
    limits.zipUnpackedBytes = 4_000_000;
    assert.equal(outcome(() => readOds(bytes, 'big.ods')), UNSAFE);
  } finally {
    Object.assign(limits, saved);
  }
});

test('a repeat whose count would pass the cell limit is refused with the cell message, and nothing is kept (14.17, 14.36)', () => {
  const before = process.memoryUsage().heapUsed;
  const cells = LIMITS.fileCells + 1;
  const columns = buildOds({ tables: [{ name: 'Huge', rows: row(cell(`table:number-columns-repeated="${cells}" office:value-type="float" office:value="1"`)) }] });
  const rows = buildOds({ tables: [{ name: 'Huge', rows: row(cell('office:value-type="float" office:value="1"'), cells) }] });
  const both = buildOds({ tables: [{ name: 'Huge', rows: row(cell('table:number-columns-repeated="1000" office:value-type="float" office:value="1"'), 1001) }] });
  const parts: string[] = [];
  assert.equal(outcome(() => readOds(columns, 'huge.ods', (part) => parts.push(part))), MESSAGES.spreadsheetTooManyCells(cells, LIMITS.fileCells));
  // The properties are read after the count, so a refused file never unpacks meta.xml.
  assert.deepEqual(parts, ['META-INF/manifest.xml', 'mimetype', 'styles.xml', 'content.xml']);
  assert.equal(outcome(() => readOds(rows, 'huge.ods')), MESSAGES.spreadsheetTooManyCells(cells, LIMITS.fileCells));
  assert.equal(outcome(() => readOds(both, 'huge.ods')), MESSAGES.spreadsheetTooManyCells(1001000, LIMITS.fileCells));
  // The three refusals kept nothing: the heap did not grow by what a million cells would take.
  const grown = (process.memoryUsage().heapUsed - before) / 1_048_576;
  assert.ok(grown < 32, `the heap grew by ${grown.toFixed(1)} MB`);
  // A file at the limit is read.
  const atLimit = buildOds({ tables: [{ name: 'Limit', rows: row(cell(`table:number-columns-repeated="${LIMITS.fileCells}" office:value-type="float" office:value="1"`)) }] });
  assert.equal(outcome(() => readOds(atLimit, 'limit.ods')), 'read');
});

test('the limits are read from LIMITS: sheets and cells (14.17, 14.18, 14.36)', () => {
  const limits = LIMITS as { -readonly [K in keyof typeof LIMITS]: number };
  const saved = { ...limits };
  try {
    // More sheets than the limit: refused with the sheet message, from the count that keeps nothing.
    const sheets = Array.from({ length: 5 }, (_, k) => ({ name: `S${k}`, rows: row(cell('office:value-type="float" office:value="1"')) }));
    limits.sheetCount = 4;
    assert.equal(outcome(() => readOds(buildOds({ tables: sheets }), 'many.ods')), MESSAGES.spreadsheetTooManySheets(5));
    assert.equal(MESSAGES.spreadsheetTooManySheets(5), 'This spreadsheet has 5 sheets. DiffDoc compares spreadsheets up to 4 sheets.');
    limits.sheetCount = 5;
    assert.equal(outcome(() => readOds(buildOds({ tables: sheets }), 'limit.ods')), 'read');

    // A trailing run of empty rows does not count: one cell and the whole sheet height is one cell.
    limits.fileCells = 1;
    limits.sheetCells = 1;
    const tall = buildOds({ tables: [{ name: 'Tall', rows: row(cell('office:value-type="float" office:value="1"')) + row(cell('table:number-columns-repeated="1024"'), 1048576) }] });
    assert.equal(outcome(() => readOds(tall, 'tall.ods')), 'read');
    // An empty cell with a format is a cell only inside the data area (14.48): a sheet with no
    // value has no data area, so its three formatted cells are not cells and the file is read.
    const styledStyles = '<style:style style:name="ce1" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>';
    const styled = buildOds({
      contentStyles: styledStyles,
      tables: [{ name: 'Styled', rows: row(cell('table:style-name="ce1" table:number-columns-repeated="3"')) }],
    });
    assert.equal(outcome(() => readOds(styled, 'styled.ods')), 'read');
    // With a value in the row the three are inside the data area: three of them are three cells,
    // and with the value the file holds four.
    const inside = buildOds({
      contentStyles: styledStyles,
      tables: [{ name: 'Styled', rows: row(cell('table:style-name="ce1" table:number-columns-repeated="3"') + cell('office:value-type="float" office:value="1"')) }],
    });
    assert.equal(outcome(() => readOds(inside, 'styled.ods')), 'This spreadsheet has 4 cells. DiffDoc compares spreadsheets up to 1 cells.');
    // Two sheets of four cells: the file is over its own limit of seven.
    limits.fileCells = 7;
    limits.sheetCells = 7;
    const two = buildOds({
      tables: [
        { name: 'A', rows: row(cell('table:number-columns-repeated="4" office:value-type="float" office:value="1"')) },
        { name: 'B', rows: row(cell('table:number-columns-repeated="4" office:value-type="float" office:value="1"')) },
      ],
    });
    assert.equal(outcome(() => readOds(two, 'two.ods')), 'This spreadsheet has 8 cells. DiffDoc compares spreadsheets up to 7 cells.');
    // The file is inside its own limit and a sheet is over the sheet limit: one message serves
    // both, and it names the file's own count.
    limits.fileCells = 10;
    limits.sheetCells = 3;
    assert.equal(outcome(() => readOds(two, 'two.ods')), 'This spreadsheet has 8 cells. DiffDoc compares spreadsheets up to 3 cells.');
    limits.sheetCells = 10;
    assert.equal(outcome(() => readOds(two, 'two.ods')), 'read');
  } finally {
    Object.assign(limits, saved);
  }
});

// ---------------------------------------------------------------------------
// Nothing is ever run, and no part outside the five is ever unpacked

const MARKER = '/tmp/diffdoc-was-run-s14d-ods';
const PAYLOAD = `#!/bin/sh\ntouch ${MARKER}\n`;
const MACRO = `Sub Main\n  Shell("touch ${MARKER}")\nEnd Sub\n`;

test('a macro, a script, an embedded object, a picture, a thumbnail and the settings are never unpacked or run; the five parts are', () => {
  assert.equal(existsSync(MARKER), false, `${MARKER} exists before the file is read`);
  const bytes = buildOds({
    namedStyles: NAMED_STYLES,
    contentStyles: CONTENT_STYLES,
    tables: [{ name: 'Sheet1', rows: row(cell('office:value-type="string"', shown('hello'))) }],
    meta: '<dc:title>Budget</dc:title><dc:creator>Ada</dc:creator>',
    extra: [
      { name: 'Basic/Standard/Module1.xml', data: MACRO, method: 0 },
      { name: 'Basic/Standard/script-lb.xml', data: '<?xml version="1.0"?><library:library xmlns:library="urn:example"/>' },
      { name: 'Basic/script-lc.xml', data: '<?xml version="1.0"?><library:libraries xmlns:library="urn:example"/>' },
      { name: 'Scripts/python/macro.py', data: PAYLOAD, method: 0 },
      { name: 'Scripts/Basic/Standard/Module1.xml', data: MACRO, method: 0 },
      { name: 'ObjectReplacements/Object 1', data: PAYLOAD, method: 0 },
      { name: 'Object 1/content.xml', data: `<office:document-content ${NS_ODS}><office:body><office:spreadsheet><table:table table:name="Inside"><table:table-row><table:table-cell office:value-type="string"><text:p>${PAYLOAD}</text:p></table:table-cell></table:table-row></table:table></office:spreadsheet></office:body></office:document-content>` },
      { name: 'Object 1/Object 1.ods', data: PAYLOAD, method: 0 },
      { name: 'Pictures/pic.jpg', data: PAYLOAD, method: 0 },
      { name: 'Thumbnails/thumbnail.png', data: PAYLOAD, method: 0 },
      { name: 'settings.xml', data: `<?xml version="1.0"?><office:document-settings ${NS_ODS}><office:settings><config:config-item xmlns:config="urn:example">${PAYLOAD}</config:config-item></office:settings></office:document-settings>` },
      { name: 'manifest.rdf', data: `<?xml version="1.0"?><rdf:RDF xmlns:rdf="urn:example">${PAYLOAD}</rdf:RDF>` },
      { name: 'Configurations2/accelerator/current.xml', data: PAYLOAD, method: 0 },
    ],
  });
  const parts: string[] = [];
  const model = readOds(bytes, 'book.ods', (part) => parts.push(part));
  // The five parts the reader names, each told once, and nothing else.
  assert.deepEqual(parts, ['META-INF/manifest.xml', 'mimetype', 'styles.xml', 'content.xml', 'meta.xml']);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'hello' });
  assert.deepEqual(model.workbook.properties, { title: 'Budget', author: 'Ada' });
  // Nothing was run: the marker file the payload would create is not there.
  assert.equal(existsSync(MARKER), false, `${MARKER} exists after the file was read: something was run`);
});

test('a formula that would run a command, and text that would, are read as text; nothing is run', () => {
  const bytes = buildOds({
    tables: [{
      name: 'Sheet1',
      rows: row(cell(`table:formula="of:=SHELL(&quot;touch ${MARKER}&quot;)" office:value-type="string" office:string-value="launched"`, shown('launched'))
        + cell('office:value-type="string"', shown(`=HYPERLINK("file:///etc/passwd","${MARKER}")`))),
    }],
    extra: [{ name: 'Basic/Standard/Module1.xml', data: MACRO, method: 0 }],
  });
  const model = readOds(bytes, 'shell.ods');
  assert.equal(cellOf(model, 0, 1, 1)!.formula, `of:=SHELL("touch ${MARKER}")`);
  assert.deepEqual(cellOf(model, 0, 1, 1)!.value, { kind: 'text', text: 'launched' });
  assert.deepEqual(cellOf(model, 0, 1, 2)!.value, { kind: 'text', text: `=HYPERLINK("file:///etc/passwd","${MARKER}")` });
  assert.equal(existsSync(MARKER), false);
});

test('an encrypted package is refused with the ODS password message, before any part but the manifest is read (14.12)', () => {
  const manifest = (entry: string) => '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">'
    + entry + '</manifest:manifest>';
  const encrypted = manifest('<manifest:file-entry manifest:full-path="content.xml">'
    + '<manifest:encryption-data manifest:checksum-type="SHA1" manifest:checksum="0c9b2e5f" manifest:algorithm-name="http://www.w3.org/2001/04/xmlenc#aes256-cbc"/>'
    + '<manifest:key-derivation manifest:key-derivation-name="PBKDF2" manifest:iteration-count="100000" manifest:salt="c2FsdA=="/></manifest:file-entry>');
  const parts: string[] = [];
  // The manifest is the only part unpacked: the mimetype part, the styles, the content and the
  // properties are never read.
  assert.equal(outcome(() => readOds(buildOds({ manifestXml: encrypted }), 'a.ods', (part) => parts.push(part))), MESSAGES.passwordProtectedOds);
  assert.deepEqual(parts, ['META-INF/manifest.xml']);
  assert.equal(MESSAGES.passwordProtectedOds, "This ODS file is password-protected, so DiffDoc can't open it. Remove the password and try again.");
  // A manifest that marks any other part as encrypted refuses the file the same way.
  for (const path of ['styles.xml', 'meta.xml', 'Pictures/pic.png', '/']) {
    const other = manifest(`<manifest:file-entry manifest:full-path="${path}"><manifest:encryption-data manifest:checksum="x"/></manifest:file-entry>`);
    assert.equal(outcome(() => readOds(buildOds({ manifestXml: other }), 'a.ods')), MESSAGES.passwordProtectedOds, path);
  }
  // A manifest with no encryption-data is an ordinary package: it is read.
  const plain = manifest('<manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>');
  assert.equal(outcome(() => readOds(buildOds({ manifestXml: plain }), 'a.ods')), 'read');
  // An element of another namespace that happens to be called encryption-data is not the ODF one.
  const foreign = manifest('<manifest:file-entry manifest:full-path="content.xml"><other:encryption-data xmlns:other="urn:example"/></manifest:file-entry>');
  assert.equal(outcome(() => readOds(buildOds({ manifestXml: foreign }), 'a.ods')), 'read');
  // A package with no manifest is not refused: the manifest is only an index.
  assert.equal(outcome(() => readOds(buildOds({ noManifest: true }), 'a.ods')), 'read');
});

// ---------------------------------------------------------------------------
// The properties

test('the document properties are read as the ODT reader reads them', () => {
  const bytes = buildOds({
    tables: [{ name: 'S', rows: '' }],
    meta: '<dc:title> Budget </dc:title><dc:subject>Third quarter</dc:subject><dc:creator>Ada</dc:creator>'
      + '<meta:keyword>q3</meta:keyword><meta:keyword>budget</meta:keyword><dc:description>Notes</dc:description>'
      + '<dc:description></dc:description>'
      + '<meta:initial-creator>Grace</meta:initial-creator><meta:creation-date>2026-12-16T09:00:00</meta:creation-date>'
      + '<dc:date>2026-12-17T09:00:00</dc:date><meta:editing-cycles>3</meta:editing-cycles><meta:editing-duration>PT2M37S</meta:editing-duration>'
      + '<meta:generator>LibreOffice</meta:generator><meta:document-statistic meta:table-count="1" meta:cell-count="0"/>'
      + '<meta:user-defined meta:name="AppVersion">12.0000</meta:user-defined>',
  });
  const model = readOds(bytes, 'p.ods');
  // Title, subject, author, keywords and description; a value is trimmed and an empty one is no
  // value; the dates, the editing counters, the generator and the user's own fields are never read.
  assert.deepEqual(model.workbook.properties, {
    title: 'Budget', subject: 'Third quarter', author: 'Ada', keywords: 'q3, budget', description: 'Notes',
  });
  // A file with no meta.xml, and one whose meta holds nothing, have no property.
  assert.deepEqual(readOds(buildOds({ tables: [{ name: 'S', rows: '' }], noMeta: true }), 'n.ods').workbook.properties, {});
  assert.deepEqual(readOds(buildOds({ tables: [{ name: 'S', rows: '' }] }), 'n.ods').workbook.properties, {});
});

// ---------------------------------------------------------------------------
// What is not a sheet, a row or a cell

test('a table inside a cell, a tracked change, a shape and a row outside the sheet are not sheets, rows or cells', () => {
  const bytes = buildOds({
    contentXml: `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS_ODS} office:version="1.2"><office:body><office:spreadsheet>`
      // What a tracked change holds is not a cell of the sheet.
      + '<table:tracked-changes><table:cell-content-change table:id="ct1"><table:cell-address table:column="0" table:row="0" table:table="0"/>'
      + '<table:previous><table:change-track-table-cell office:value-type="string"><text:p>cell1</text:p></table:change-track-table-cell></table:previous>'
      + '</table:cell-content-change></table:tracked-changes>'
      + '<table:table table:name="Real">'
      // A shape with text sits beside the rows.
      + '<table:shapes><draw:frame draw:name="Text box"><draw:text-box><text:p>a shape</text:p></draw:text-box></draw:frame></table:shapes>'
      + '<table:table-column table:style-name="co1" table:number-columns-repeated="2"/>'
      // Rows in the header-rows wrapper and in a row group are rows of the sheet.
      + '<table:table-header-rows>' + row(cell('office:value-type="string"', shown('header'))) + '</table:table-header-rows>'
      + '<table:table-rows>' + row(cell('office:value-type="string"', shown('one')) + cell('', '<table:table table:name="Inside"><table:table-row>'
      + cell('office:value-type="string"', shown('nested')) + '</table:table-row></table:table>')) + '</table:table-rows>'
      + '<table:table-row-group>' + row(cell('office:value-type="string"', shown('two'))) + '</table:table-row-group>'
      // A cell that is not written straight into the row is not a cell.
      + '<table:table-row><table:table-cell office:value-type="string"><text:p>three</text:p></table:table-cell></table:table-row>'
      + '</table:table>'
      // A table that is not written straight into the spreadsheet is not a sheet.
      + '<table:table-group><table:table table:name="Other"><table:table-row>' + cell('office:value-type="string"', shown('elsewhere')) + '</table:table-row></table:table></table:table-group>'
      + '</office:spreadsheet></office:body></office:document-content>',
  });
  const model = readOds(bytes, 'x.ods');
  assert.deepEqual(model.workbook.sheets.map((sheet) => sheet.name), ['Real']);
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((cell) => [cell.row, cell.column, (cell.value as { text: string }).text]), [
    [1, 1, 'header'], [2, 1, 'one'], [3, 1, 'two'], [4, 1, 'three'],
  ]);
});

// ---------------------------------------------------------------------------
// The bounds

test('the zip limits refuse a part that lies about its size and a package with too many entries', () => {
  const honest = buildOds({ tables: [{ name: 'S', rows: row(cell('office:value-type="float" office:value="1"')) }] });
  assert.equal(outcome(() => readOds(honest, 'b.ods')), 'read');
  // A part the reader never asks for is never unpacked, so a lie in it is never seen.
  const unasked = buildOds({
    tables: [{ name: 'S', rows: row(cell('office:value-type="float" office:value="1"')) }],
    extra: [{ name: 'Pictures/pic.xml', data: `<x><!--${' '.repeat(5_000_000)}--></x>`, declaredSize: 1_000 }],
  });
  assert.equal(outcome(() => readOds(unasked, 'l.ods')), 'read');
  // A content part that declares 1,000 bytes and really holds 5 MB is refused after a bounded
  // number of real bytes, while it is unpacked (the Word reader's decision 49).
  const liar = buildZip([
    { name: 'mimetype', data: ODS_TYPE, method: 0 },
    { name: 'content.xml', data: `<office:document-content ${NS_ODS}><!--${' '.repeat(5_000_000)}--></office:document-content>`, declaredSize: 1_000 },
  ]);
  assert.equal(outcome(() => readOds(liar, 'l.ods')), UNSAFE);
  // More entries than the limit, refused from the file list before anything is unpacked.
  const many = buildOds({
    tables: [{ name: 'S', rows: '' }],
    extra: Array.from({ length: LIMITS.zipEntries }, (_, k) => ({ name: `f${k}.xml`, data: 'x', method: 0 as const })),
  });
  assert.equal(outcome(() => readOds(many, 'm.ods')), UNSAFE);
});

test('the XML rules: a DOCTYPE and nesting deeper than the limit are unsafe, and XML that is not well-formed is damaged', () => {
  const doctype = buildOds({
    contentXml: `<?xml version="1.0"?><!DOCTYPE office:document-content [<!ENTITY x "y">]><office:document-content ${NS_ODS}><office:body/></office:document-content>`,
  });
  assert.equal(outcome(() => readOds(doctype, 'd.ods')), UNSAFE);

  const deep = buildOds({
    contentXml: `<?xml version="1.0"?><office:document-content ${NS_ODS}>${'<a>'.repeat(LIMITS.xmlMaxDepth + 4)}${'</a>'.repeat(LIMITS.xmlMaxDepth + 4)}</office:document-content>`,
  });
  assert.equal(outcome(() => readOds(deep, 'deep.ods')), UNSAFE);

  const broken = buildOds({
    contentXml: `<?xml version="1.0"?><office:document-content ${NS_ODS}><office:body><office:spreadsheet><table:table table:name="S"><table:table-row></office:document-content>`,
  });
  assert.equal(outcome(() => readOds(broken, 'broken.ods')), DAMAGED);
  // A styles part and a meta part that are not well-formed are damaged as well.
  const brokenStyles = buildOds({ tables: [{ name: 'S', rows: '' }], stylesXml: `<?xml version="1.0"?><office:document-styles ${NS_ODS}><office:styles>` });
  assert.equal(outcome(() => readOds(brokenStyles, 'broken.ods')), DAMAGED);
  const brokenMeta = buildOds({ tables: [{ name: 'S', rows: '' }], metaXml: `<?xml version="1.0"?><office:document-meta ${NS_ODS}><office:meta>` });
  assert.equal(outcome(() => readOds(brokenMeta, 'broken.ods')), DAMAGED);
});

test('a package that is not an OpenDocument Spreadsheet file is damaged', () => {
  const table = [{ name: 'S', rows: row(cell('office:value-type="float" office:value="1"')) }];
  assert.equal(outcome(() => readOds(buildOds({ tables: table, mimetype: 'application/vnd.oasis.opendocument.text' }), 'a.ods')), DAMAGED);
  assert.equal(outcome(() => readOds(buildOds({ tables: table, noMimetype: true }), 'a.ods')), DAMAGED);
  assert.equal(outcome(() => readOds(buildOds({ tables: table, noStyles: true }), 'a.ods')), 'read');
  // No content part, and bytes that are not a zip at all.
  assert.equal(outcome(() => readOds(buildZip([{ name: 'mimetype', data: ODS_TYPE, method: 0 }, { name: 'styles.xml', data: '<x/>' }]), 'a.ods')), DAMAGED);
  assert.equal(outcome(() => readOds(new TextEncoder().encode('not a zip'), 'a.ods')), DAMAGED);
});

test('a cell that contradicts itself, and a table with no name, are damaged', () => {
  const of = (cells: string) => outcome(() => readOds(buildOds({ tables: [{ name: 'S', rows: row(cells) }] }), 'b.ods'));
  // A type with no value, a type the file does not define, a value that is not a number.
  assert.equal(of(cell('office:value-type="float"')), DAMAGED);
  assert.equal(of(cell('office:value-type="date"')), DAMAGED);
  assert.equal(of(cell('office:value-type="money" office:value="1"')), DAMAGED);
  assert.equal(of(cell('office:value-type="float" office:value="not a number"')), DAMAGED);
  // A repeat that is not a whole number of at least 1.
  assert.equal(of(cell('table:number-columns-repeated="0" office:value-type="float" office:value="1"')), DAMAGED);
  assert.equal(of(cell('table:number-columns-repeated="many" office:value-type="float" office:value="1"')), DAMAGED);
  assert.equal(outcome(() => readOds(buildOds({ tables: [{ name: 'S', rows: row(cell('office:value-type="float" office:value="1"'), 0) }] }), 'b.ods')), DAMAGED);
  // A sheet with no name.
  const unnamed = buildOds({ contentXml: `<?xml version="1.0"?><office:document-content ${NS_ODS}><office:body><office:spreadsheet><table:table><table:table-row/></table:table></office:spreadsheet></office:body></office:document-content>` });
  assert.equal(outcome(() => readOds(unnamed, 'b.ods')), DAMAGED);
  // A spreadsheet with no table is a workbook with no sheet.
  const none = buildOds({ contentXml: `<?xml version="1.0"?><office:document-content ${NS_ODS}><office:body><office:spreadsheet/></office:body></office:document-content>` });
  assert.deepEqual(readOds(none, 'b.ods').workbook.sheets, []);
});

test('the front desk is not turned on by this part: an ODS pair is still refused as unsupported', () => {
  const bytes = buildOds({ tables: [{ name: 'S', rows: row(cell('office:value-type="float" office:value="1"')) }] });
  const answer = checkFiles({ name: 'old.ods', bytes }, { name: 'new.ods', bytes });
  assert.deepEqual(answer, { kind: 'refused', file: 'old', message: MESSAGES.unsupportedFormat('ods') });
});

// ---------------------------------------------------------------------------
// The workbook's own default (the owner's answers of 2026-12-18, 14.52 and 14.53)

test("a style is compared with the workbook's own default: B1 on a style identical to the default gives the same cells as A1 with no style (14.52, 14.53)", () => {
  // The default style of the family is bold, and so is the named style "Default" over it.
  const namedStyles = '<style:default-style style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:default-style>'
    + '<style:style style:name="Default" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>'
    + '<style:style style:name="Same" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>'
    + '<style:style style:name="Heir" style:family="table-cell" style:parent-style-name="Default"/>';
  const sheet = (b1: string) => row(number(1) + b1 + cell('table:style-name="Same"') + cell('table:style-name="Heir"'));
  const styled = readOds(buildOds({ namedStyles, tables: [{ name: 'S', rows: sheet(cell('table:style-name="Same" office:value-type="float" office:value="1"')) }] }), 'styled.ods');
  const plain = readOds(buildOds({ namedStyles, tables: [{ name: 'S', rows: sheet(number(1)) }] }), 'plain.ods');
  // A1 names no style and B1 a style that says what the default says: the same cells.
  assert.deepEqual(styled.workbook.sheets, plain.workbook.sheets);
  assert.deepEqual(cellOf(styled, 0, 1, 2)!.value, { kind: 'number', number: 1 });
  assert.equal(cellOf(styled, 0, 1, 1)!.format, undefined);
  assert.equal(cellOf(styled, 0, 1, 2)!.format, undefined);
  // An empty cell whose style adds nothing to the default is not a cell, and does not count (14.53).
  assert.equal(cellOf(styled, 0, 1, 3), undefined);
  assert.equal(cellOf(styled, 0, 1, 4), undefined);
  assert.equal(styled.workbook.sheets[0]!.cells.length, 2);
});

test("a style that really differs from the workbook's own default shows exactly what differs (14.52)", () => {
  // The default is the named style "Default" (black) standing on what the default style of the
  // family gives: its font name and its size, Liberation Sans 10 pt, and not its yellow fill or its
  // border (14.60). Every other style changes one thing. The styles that name no parent stand on
  // "Default" (14.60), so they have its black and turn nothing off. (Changed in round 6: until
  // 14.60 the styles that name no parent stood on the default style of the family alone, and the
  // fill and the border of that style were part of the default.)
  const namedStyles = '<number:number-style style:name="N2"><number:number number:decimal-places="2" number:min-integer-digits="1"/></number:number-style>'
    + '<style:default-style style:family="table-cell">'
    + '<style:table-cell-properties fo:background-color="#ffff00" fo:border="0.5pt solid #000000"/>'
    + '<style:text-properties style:font-name="Liberation Sans" fo:font-size="10pt"/>'
    + '</style:default-style>'
    + '<style:style style:name="Default" style:family="table-cell"><style:text-properties fo:color="#000000"/></style:style>'
    + '<style:style style:name="Again" style:family="table-cell" style:parent-style-name="Default">'
    + '<style:table-cell-properties fo:background-color="#ffff00" fo:border="0.5pt solid #000000"/>'
    + '<style:text-properties style:font-name="Liberation Sans" fo:font-size="10pt" fo:color="#000000"/>'
    + '</style:style>'
    + '<style:style style:name="Bold" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>'
    + '<style:style style:name="Green" style:family="table-cell"><style:table-cell-properties fo:background-color="#00ff00"/></style:style>'
    + '<style:style style:name="Money" style:family="table-cell" style:data-style-name="N2"/>'
    + '<style:style style:name="Big" style:family="table-cell"><style:text-properties fo:font-size="12pt"/></style:style>'
    + '<style:style style:name="Right" style:family="table-cell"><style:paragraph-properties fo:text-align="end"/></style:style>';
  const names = [undefined, 'Default', 'Again', 'Bold', 'Green', 'Money', 'Big', 'Right'];
  const cells = names.map((name, k) => cell(`${name === undefined ? '' : `table:style-name="${name}" `}office:value-type="float" office:value="${k + 1}"`)).join('');
  const model = readOds(buildOds({ namedStyles, tables: [{ name: 'S', rows: row(cells) }] }), 'differs.ods');
  const formatOf = (column: number) => cellOf(model, 0, 1, column)!.format;
  assert.deepEqual(model.workbook.defaultFormat, { font: 'Liberation Sans', size: 10, colour: '#000000' });
  assert.equal(formatOf(1), undefined, 'a cell with no style looks like the default');
  assert.equal(formatOf(2), undefined, 'the default itself is no format');
  // "Again" says again the default's font, size and colour, and the fill and the border of the
  // default style of the family, which are not part of the default (14.60).
  assert.deepEqual(formatOf(3), { fill: '#FFFF00', border: '0.5pt solid #000000' });
  assert.deepEqual(formatOf(4), { bold: true });
  assert.deepEqual(formatOf(5), { fill: '#00FF00' });
  assert.deepEqual(formatOf(6), { numberFormat: '0.00' });
  assert.deepEqual(formatOf(7), { size: 12 });
  assert.deepEqual(formatOf(8), { alignment: 'right' });
});

test("a column default that is bold still makes its value cells bold, and shows only what differs from the workbook's default (14.45, 14.52)", () => {
  const namedStyles = '<style:default-style style:family="table-cell"><style:text-properties style:font-name="Liberation Sans" fo:font-size="10pt"/></style:default-style>'
    + '<style:style style:name="Default" style:family="table-cell"><style:text-properties fo:color="#000000"/></style:style>'
    + '<style:style style:name="Bold" style:family="table-cell" style:parent-style-name="Default"><style:text-properties fo:font-weight="bold"/></style:style>';
  const bytes = buildOds({
    namedStyles,
    tables: [{
      name: 'S',
      rows: '<table:table-column table:default-cell-style-name="Bold"/>'
        + row(number(1) + number(2) + cell('table:style-name="Default" office:value-type="float" office:value="3"'))
        + row(cell() + cell('table:style-name="Bold" office:value-type="float" office:value="4"') + cell()),
    }],
  });
  const model = readOds(bytes, 'column.ods');
  // The column's default makes the value cell of the first column bold, and shows nothing else.
  assert.deepEqual(cellOf(model, 0, 1, 1)!.format, { bold: true });
  // A cell with a style of its own keeps it, and one that names the default has no format.
  assert.deepEqual(cellOf(model, 0, 2, 2)!.format, { bold: true });
  assert.equal(cellOf(model, 0, 1, 3)!.format, undefined);
  // An empty cell is never made a cell by a default (14.45).
  assert.equal(cellOf(model, 0, 2, 1), undefined);
  assert.equal(cellOf(model, 0, 2, 3), undefined);
});

// ---------------------------------------------------------------------------
// The real look (the owner's answer of 2026-12-24, 14.56): each workbook keeps its own default look
// beside its cells (the default style of the family with the named style "Default" over it), and
// a cell says also what it turns off in that default, so two cells are compared by what they
// really look like (compare/sheetLook.ts).
//
// Gap (iv) of the round cannot happen in an ODS: a number format is a tree of elements, and the
// reader writes a text in it in quotes ('"General"'), so the code "General" is never read.

/** A workbook of one sheet whose row 1 holds the cells given. */
const odsOf = (namedStyles: string, cells: string, name: string) =>
  readOds(buildOds({ namedStyles, tables: [{ name: 'S', rows: row(cells) }] }), name);
/** The look a cell really has, from its workbook's default and its own format. */
const odsLook = (model: SheetModel, column: number) =>
  cellLook(model.workbook.defaultFormat, cellOf(model, 0, 1, column)?.format);
/** The default style of the family with the text properties given. */
const familyDefault = (text: string) =>
  `<style:default-style style:family="table-cell"><style:text-properties ${text}/></style:default-style>`;
const value = (k: number, style?: string) =>
  cell(`${style === undefined ? '' : `table:style-name="${style}" `}office:value-type="float" office:value="${k}"`);

test('(i) the default font changes from Calibri 11 to Arial 10: an unstyled cell has two different looks (14.56)', () => {
  const before = odsOf(familyDefault('style:font-name="Calibri" fo:font-size="11pt"'), value(1), 'before.ods');
  const after = odsOf(familyDefault('style:font-name="Arial" fo:font-size="10pt"'), value(1), 'after.ods');
  assert.deepEqual(before.workbook.defaultFormat, { font: 'Calibri', size: 11 });
  assert.deepEqual(after.workbook.defaultFormat, { font: 'Arial', size: 10 });
  assert.equal(cellOf(before, 0, 1, 1)!.format, undefined);
  assert.equal(cellOf(after, 0, 1, 1)!.format, undefined);
  assert.ok(!sameLook(odsLook(before, 1), odsLook(after, 1)));
});

test('(ii) a cell that is Arial 10 in both files has the same look when the default changes from Calibri to Arial (14.56)', () => {
  const arial = '<style:style style:name="Arial10" style:family="table-cell" style:parent-style-name="Default">'
    + '<style:text-properties style:font-name="Arial" fo:font-size="10pt"/></style:style>';
  const before = odsOf(familyDefault('style:font-name="Calibri" fo:font-size="11pt"') + arial, value(1, 'Arial10'), 'before.ods');
  const after = odsOf(familyDefault('style:font-name="Arial" fo:font-size="10pt"'), value(1), 'after.ods');
  assert.deepEqual(cellOf(before, 0, 1, 1)!.format, { font: 'Arial', size: 10 });
  assert.deepEqual(odsLook(before, 1), { font: 'Arial', size: 10 });
  assert.ok(sameLook(odsLook(before, 1), odsLook(after, 1)));
});

test('(iii) the default is bold on yellow and one cell is made plain: the plain cell turns the fill off and the looks differ (14.56)', () => {
  const loud = '<style:style style:name="Default" style:family="table-cell">'
    + '<style:table-cell-properties fo:background-color="#ffff00"/><style:text-properties fo:font-weight="bold"/></style:style>';
  const plain = '<style:style style:name="Plain" style:family="table-cell" style:parent-style-name="Default">'
    + '<style:table-cell-properties fo:background-color="transparent"/><style:text-properties fo:font-weight="normal"/></style:style>';
  const before = odsOf(loud + plain, value(1) + value(2), 'before.ods');
  // B1 is an empty cell made plain, inside the data area (14.48), for C1 holds a value.
  const after = odsOf(loud + plain, value(1, 'Plain') + cell('table:style-name="Plain"') + value(2), 'after.ods');
  // The file names no font size anywhere, so the default is 10 pt, as LibreOffice shows it (14.66).
  assert.deepEqual(after.workbook.defaultFormat, { bold: true, size: 10, fill: '#FFFF00' });
  assert.deepEqual(cellOf(after, 0, 1, 1)!.format, { bold: false, unset: ['fill'] });
  assert.deepEqual(odsLook(after, 1), { size: 10 });
  assert.ok(!sameLook(odsLook(before, 1), odsLook(after, 1)), 'the cell made plain');
  assert.ok(sameLook(odsLook(before, 2), odsLook(after, 3)), 'the cell left alone');
  // An empty cell that turns something off in the default is a cell (14.53, 14.56).
  assert.deepEqual(cellOf(after, 0, 1, 2), { row: 1, column: 2, value: { kind: 'empty' }, format: { bold: false, unset: ['fill'] } });
});

test('(v) a style that says "not bold" and "not italic" outright has the same look as one that says nothing (14.56)', () => {
  // The shape of SampleSS.ods: a style that writes the normal weight and slant out.
  const normal = '<style:style style:name="Normal" style:family="table-cell" style:parent-style-name="Default">'
    + '<style:text-properties fo:font-weight="normal" fo:font-style="normal"/></style:style>';
  const model = odsOf(familyDefault('style:font-name="Liberation Sans" fo:font-size="10pt"') + normal,
    value(1) + value(2, 'Normal') + cell('table:style-name="Normal"') + value(3), 'normal.ods');
  assert.equal(cellOf(model, 0, 1, 2)!.format, undefined);
  assert.ok(sameLook(odsLook(model, 1), odsLook(model, 2)));
  // An empty cell on that style sets nothing, so it is not a cell (14.53).
  assert.equal(cellOf(model, 0, 1, 3), undefined);
});

test('the looks are right when neither default sets anything but the size LibreOffice gives, 10 pt (14.56, 14.66)', () => {
  const bold = '<style:style style:name="Bold" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>';
  const one = odsOf(bold, value(1) + value(2, 'Bold'), 'one.ods');
  const two = odsOf(bold, value(1, 'Bold') + value(2, 'Bold'), 'two.ods');
  // The file declares no default style of the family and no "Default": the size is 10 pt (14.66).
  assert.deepEqual(one.workbook.defaultFormat, { size: 10 });
  assert.deepEqual(cellOf(one, 0, 1, 2)!.format, { bold: true });
  assert.deepEqual(odsLook(one, 2), { bold: true, size: 10 });
  assert.ok(!sameLook(odsLook(one, 1), odsLook(two, 1)));
  assert.ok(sameLook(odsLook(one, 2), odsLook(two, 2)));
});

// ---------------------------------------------------------------------------
// The chain of a cell style (the owner's answer of 2026-12-24, 14.60): "An ODS cell style is
// resolved as LibreOffice shows it: a style that names no parent, or one that is not there, stands
// on "Default", and the family's default style gives only its font name and its size." The files
// are LibreOffice's proof files (review-shots/s14-e/r6-c2-make-ods-chain.py), and every expected
// look is what LibreOffice 26.2 shows for them.

/** The family default style of the proof: DejaVu Serif 14 pt, italic, blue, bold, a yellow fill, a border, right-aligned and "0.00". */
const LOUD_FAMILY = '<number:number-style style:name="N1"><number:number number:decimal-places="2" number:min-integer-digits="1"/></number:number-style>'
  + '<style:default-style style:family="table-cell" style:data-style-name="N1">'
  + '<style:table-cell-properties fo:background-color="#FFFF00" fo:border="0.74pt solid #000000"/>'
  + '<style:paragraph-properties fo:text-align="end"/>'
  + '<style:text-properties style:font-name="DejaVu Serif" fo:font-size="14pt" fo:font-style="italic" fo:color="#0000FF" fo:font-weight="bold"/>'
  + '</style:default-style>';
const RED_DEFAULT = '<style:style style:name="Default" style:family="table-cell"><style:text-properties fo:color="#FF0000"/></style:style>';
/** No parent; no parent with a green fill; a parent that is not there; under "Default"; under a style with no parent; under "Default" with 9 pt. */
const CHAIN = '<style:style style:name="NP" style:family="table-cell"/>'
  + '<style:style style:name="NP2" style:family="table-cell"><style:table-cell-properties fo:background-color="#00FF00"/></style:style>'
  + '<style:style style:name="MP" style:family="table-cell" style:parent-style-name="Nope"/>'
  + '<style:style style:name="KID" style:family="table-cell" style:parent-style-name="Default"/>'
  + '<style:style style:name="GRAND" style:family="table-cell" style:parent-style-name="NP"/>'
  + '<style:style style:name="DEFKID" style:family="table-cell" style:parent-style-name="Default"><style:text-properties fo:font-size="9pt"/></style:style>';
const CHAIN_CELLS = [undefined, 'Default', 'NP', 'NP2', 'MP', 'KID', 'GRAND', 'DEFKID'].map((name) => value(5, name)).join('');

test('a style with no parent and one whose parent is not there stand on "Default", and the default style of the family gives only its font name and its size (14.60)', () => {
  const model = odsOf(LOUD_FAMILY + RED_DEFAULT + CHAIN, CHAIN_CELLS, 'chain.ods');
  const red = { font: 'DejaVu Serif', size: 14, colour: '#FF0000' };
  assert.deepEqual(model.workbook.defaultFormat, red);
  // What LibreOffice shows: A1 to H1.
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((column) => odsLook(model, column)),
    [red, red, red, { ...red, fill: '#00FF00' }, red, red, red, { ...red, size: 9 }]);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((column) => cellOf(model, 0, 1, column)!.format),
    [undefined, undefined, undefined, { fill: '#00FF00' }, undefined, undefined, undefined, { size: 9 }]);
});

test('a file with no "Default" stands every style on the font name and the size of the default style of the family (14.60)', () => {
  const model = odsOf(LOUD_FAMILY + CHAIN, CHAIN_CELLS, 'nodefault.ods');
  const plain = { font: 'DejaVu Serif', size: 14 };
  assert.deepEqual(model.workbook.defaultFormat, plain);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map((column) => odsLook(model, column)),
    [plain, plain, plain, { ...plain, fill: '#00FF00' }, plain, plain, plain, { ...plain, size: 9 }]);
});

test('"Default" stands on no parent even when it names one, and two styles that name each other stand on "Default" (14.60)', () => {
  const loop = '<style:style style:name="Default" style:family="table-cell" style:parent-style-name="Base"><style:text-properties fo:color="#FF0000"/></style:style>'
    + '<style:style style:name="Base" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>'
    + '<style:style style:name="A" style:family="table-cell" style:parent-style-name="B"/>'
    + '<style:style style:name="B" style:family="table-cell" style:parent-style-name="A"/>';
  const model = odsOf(LOUD_FAMILY + loop, value(5) + value(5, 'A') + value(5, 'Base'), 'loop.ods');
  const red = { font: 'DejaVu Serif', size: 14, colour: '#FF0000' };
  assert.deepEqual(model.workbook.defaultFormat, red);
  // What LibreOffice shows: A1 and B1 red, C1 red and bold.
  assert.deepEqual([1, 2, 3].map((column) => odsLook(model, column)), [red, red, { ...red, bold: true }]);
});

// ---------------------------------------------------------------------------
// The border of a merged range in an ODS (the owner's answer of 2026-12-24, 14.65, and the brief of
// round 7: "prove whether LibreOffice takes the sides from the top-left cell's own style or from the
// covered cells"). LibreOffice 26.2 shows the four sides of the cell that spans the range, from its
// own style, and draws none of the covered cells' (review-shots/s14-e/r7-c2-make-probes.py,
// m-ods.ods, also drawn to a PDF). So the reader keeps the spanning cell's own format and drops the
// covered cells, as it did.

test('14.65: a merged range of an ODS has the four sides of its spanning cell\'s own style, and the covered cells\' styles do not count, as LibreOffice shows it', () => {
  const line = (colour: string) => `0.06pt solid ${colour}`;
  const contentStyles = [
    ['lt', `fo:border-left="${line('#000000')}" fo:border-top="${line('#000000')}" fo:border-right="none" fo:border-bottom="none"`],
    ['r', `fo:border-right="${line('#ff0000')}" fo:border-left="none" fo:border-top="none" fo:border-bottom="none"`],
    ['b', `fo:border-bottom="${line('#0000ff')}" fo:border-left="none" fo:border-top="none" fo:border-right="none"`],
    ['rb', `fo:border-right="${line('#00ff00')}" fo:border-bottom="${line('#00ff00')}" fo:border-left="none" fo:border-top="none"`],
  ].map(([name, sides]) => `<style:style style:name="${name}" style:family="table-cell" style:parent-style-name="Default"><style:table-cell-properties ${sides}/></style:style>`).join('');
  const spans = (style: string, k: number, columns: number, rows: number) => cell(
    `${style === '' ? '' : `table:style-name="${style}" `}table:number-columns-spanned="${columns}" table:number-rows-spanned="${rows}" office:value-type="float" office:value="${k}"`);
  const rows = row(cell())
    + row(cell() + spans('lt', 1, 3, 3) + covered() + covered('table:style-name="r"'))
    + row(cell() + covered() + covered() + covered())
    + row(cell() + covered('table:style-name="b"') + covered() + covered())
    + row(cell())
    + row(cell() + spans('rb', 2, 3, 3) + covered() + covered())
    + row(cell() + covered() + covered() + covered())
    + row(cell() + covered() + covered() + covered())
    + row(cell())
    + row(cell() + cell('table:number-columns-spanned="2" table:number-rows-spanned="1"') + covered('table:style-name="r"'));
  const model = readOds(buildOds({ contentStyles, tables: [{ name: 'S', rows }] }), 'merged.ods');
  const borderOf = (row: number, column: number) => {
    const found = cellOf(model, 0, row, column);
    return found === undefined ? 'no cell' : (cellLook(model.workbook.defaultFormat, found.format).border ?? null);
  };
  assert.equal(borderOf(2, 2), 'left=0.06pt solid #000000 right=none top=0.06pt solid #000000 bottom=none');
  // Its own right and bottom count in an ODS, unlike an XLSX or an XLS.
  assert.equal(borderOf(6, 2), 'left=none right=0.06pt solid #00ff00 top=none bottom=0.06pt solid #00ff00');
  // A spanning cell with no style and no value is not a cell, whatever its covered cells name.
  assert.equal(borderOf(10, 2), 'no cell');
  assert.deepEqual(model.workbook.sheets[0]!.cells.map((found) => [found.row, found.column]), [[2, 2], [6, 2]]);
});

// ---------------------------------------------------------------------------
// The answer of 2026-12-24, 14.66: "An ODS cell whose styles name no font size is 10 pt, as
// LibreOffice shows it. An ODS value cell with no style of its own, whose row and column both name a
// default cell style, takes the two together, as LibreOffice shows them." Every expected look is what
// LibreOffice 26.2 shows for the same file (review-shots/s14-e/r7-c2-make-probes.py).

test('14.66: a cell whose styles name no font size is 10 pt, also when the file declares no default style of the family at all', () => {
  const bold = '<style:style style:name="bold" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style>';
  const cells = row(value(1)) + row(value(2, 'bold'));
  // d1-no-default.ods: no default style of the family and no "Default".
  const none = readOds(buildOds({ contentStyles: bold, tables: [{ name: 'S', rows: cells }] }), 'd1.ods');
  assert.deepEqual(none.workbook.defaultFormat, { size: 10 });
  assert.deepEqual(cellLook(none.workbook.defaultFormat, cellOf(none, 0, 1, 1)?.format), { size: 10 });
  assert.deepEqual(cellLook(none.workbook.defaultFormat, cellOf(none, 0, 2, 1)?.format), { bold: true, size: 10 });
  // d2-default-no-size.ods: a default style of the family with a font name and no size.
  const noSize = readOds(buildOds({
    namedStyles: familyDefault('style:font-name="Liberation Sans"') + '<style:style style:name="Default" style:family="table-cell"/>',
    contentStyles: bold, tables: [{ name: 'S', rows: cells }],
  }), 'd2.ods');
  assert.deepEqual(noSize.workbook.defaultFormat, { font: 'Liberation Sans', size: 10 });
  assert.equal(cellOf(noSize, 0, 1, 1)!.format, undefined);
  // A size a style names is that size, and a cell of 10 pt in a file that names none looks the same as one of 10 pt named.
  const named = readOds(buildOds({ namedStyles: familyDefault('style:font-name="Liberation Sans" fo:font-size="10pt"'), tables: [{ name: 'S', rows: row(value(1)) }] }), 'named.ods');
  assert.ok(sameLook(cellLook(noSize.workbook.defaultFormat, cellOf(noSize, 0, 1, 1)?.format), cellLook(named.workbook.defaultFormat, cellOf(named, 0, 1, 1)?.format)));
});

test('14.66: a value cell whose row and column both name a default cell style has the row\'s style whole, with its parents, as LibreOffice shows the two', () => {
  // r-rowcol-trail.ods: twelve cases, case k at row 2k and column k; each value cell is followed by
  // an empty cell in its own row. LibreOffice 26.2 shows the row's style whole in all twelve, the
  // same property named by both, each style on a parent of its own, and a named style on either side.
  const namedStyles = familyDefault('style:font-name="Liberation Sans" fo:font-size="10pt"')
    + '<style:style style:name="Default" style:family="table-cell"/>'
    + '<style:style style:name="P1" style:family="table-cell" style:parent-style-name="Default"><style:text-properties fo:font-size="14pt"/></style:style>'
    + '<style:style style:name="Q1" style:family="table-cell" style:parent-style-name="Default"><style:text-properties fo:font-style="italic"/></style:style>'
    + '<style:style style:name="P2" style:family="table-cell" style:parent-style-name="Default"><style:text-properties fo:font-weight="normal"/></style:style>'
    + '<number:date-style style:name="Ndate"><number:day number:style="long"/><number:text>/</number:text><number:month number:style="long"/><number:text>/</number:text><number:year/></number:date-style>'
    // The proof file's data styles also say number:min-decimal-places, which is round 7's third commit (14.64).
    + '<number:number-style style:name="N2"><number:number number:decimal-places="2" number:min-integer-digits="1"/></number:number-style>'
    + '<number:number-style style:name="N3"><number:number number:decimal-places="3" number:min-integer-digits="1"/></number:number-style>';
  const auto = ([
    ['fy', 'Default', '', '<style:table-cell-properties fo:background-color="#ffff00"/>'],
    ['fr', 'Default', '', '<style:table-cell-properties fo:background-color="#ff0000"/>'],
    ['bo', 'Default', '', '<style:text-properties fo:font-weight="bold"/>'],
    ['fyP1', 'P1', '', '<style:table-cell-properties fo:background-color="#ffff00"/>'],
    ['boQ1', 'Q1', '', '<style:text-properties fo:font-weight="bold"/>'],
    ['date', 'Default', ' style:data-style-name="Ndate"', ''],
    ['none', 'Default', '', ''],
    ['onP2', 'P2', '', '<style:table-cell-properties fo:background-color="#00ff00"/>'],
    ['s12', 'Default', '', '<style:text-properties fo:font-size="12pt"/>'],
    ['s16', 'Default', '', '<style:text-properties fo:font-size="16pt"/>'],
    ['n2', 'Default', ' style:data-style-name="N2"', ''],
    ['n3', 'Default', ' style:data-style-name="N3"', ''],
  ] as const).map(([name, parent, data, inside]) => `<style:style style:name="${name}" style:family="table-cell" style:parent-style-name="${parent}"${data}>${inside}</style:style>`).join('');
  const cases = [
    ['fy', 'bo'], ['fy', 'fr'], ['fyP1', 'boQ1'], ['P1', 'Q1'], ['fy', 'date'], ['none', 'bo'],
    ['onP2', 'bo'], ['fy', 'Q1'], ['P1', 'bo'], ['s12', 's16'], ['n2', 'date'], ['fy', 'n3'],
  ] as const;
  const columns = cases.map(([, column]) => `<table:table-column table:default-cell-style-name="${column}"/>`).join('');
  const rows = cases.map(([rowStyle], k) => row(cell())
    + `<table:table-row table:default-cell-style-name="${rowStyle}">${cell().repeat(k)}${k === 4
      ? cell('office:value-type="date" office:date-value="2026-12-03"') : cell('office:value-type="float" office:value="1.5"')}${cell()}</table:table-row>`).join('');
  const model = readOds(buildOds({ namedStyles, contentStyles: auto, tables: [{ name: 'S', rows: columns + rows }] }), 'rowcol.ods');
  const looks = cases.map((_, k) => cellLook(model.workbook.defaultFormat, cellOf(model, 0, 2 * (k + 1), k + 1)?.format));
  const base = { font: 'Liberation Sans', size: 10 };
  assert.deepEqual(looks, [
    { ...base, fill: '#FFFF00' },
    { ...base, fill: '#FFFF00' },
    { ...base, size: 14, fill: '#FFFF00' },
    { ...base, size: 14 },
    { ...base, fill: '#FFFF00' },
    base,
    { ...base, fill: '#00FF00' },
    { ...base, fill: '#FFFF00' },
    { ...base, size: 14 },
    { ...base, size: 12 },
    { ...base, numberFormat: '0.00' },
    { ...base, fill: '#FFFF00' },
  ]);
});

// ---------------------------------------------------------------------------
// One number format written two ways (the owner's answer of 2026-12-24, 14.64): "Two number format
// codes that show every value the same way are the same number format." LibreOffice 26.2 adds
// attributes to a data style when it saves a file, and each changes nothing shown when its value is
// the one the code already says (measured on cachedValue.ods saved again, and on the data styles
// LibreOffice writes for the same codes, review-shots/s14-e-round7.md).

const LOEXT = 'urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0';
/** A data style of the given root element. */
const dataStyleOf = (name: string, inner: string, root = 'number:number-style') => `<${root} style:name="${name}">${inner}</${root}>`;
/** A sheet whose row 1 holds the number 1 on each data style named, in order. */
function onDataStyles(styles: string, names: readonly string[]): SheetModel {
  return readOds(buildOds({
    contentStyles: styles + names.map((name) => `<style:style style:name="c-${name}" style:family="table-cell" style:data-style-name="${name}"/>`).join(''),
    tables: [{ name: 'S', rows: row(names.map((name) => cell(`table:style-name="c-${name}" office:value-type="float" office:value="1"`)).join('')) }],
  }), 'saved.ods');
}
const CURRENCY = '<number:currency-symbol number:language="en" number:country="US">$</number:currency-symbol>';
/** The currency data style of cachedValue.ods, red when negative, with the attribute LibreOffice adds or without it. */
const currencyOf = (name: string, added: string) =>
  dataStyleOf(`${name}P0`, `${CURRENCY}<number:number number:decimal-places="2"${added} number:min-integer-digits="1" number:grouping="true"/>`, 'number:currency-style')
  + dataStyleOf(name, `<style:text-properties fo:color="#ff0000"/><number:text>-</number:text>${CURRENCY}<number:number number:decimal-places="2"${added} number:min-integer-digits="1" number:grouping="true"/><style:map style:condition="value()&gt;=0" style:apply-style-name="${name}P0"/>`, 'number:currency-style');

test('14.64: an ODS data style LibreOffice saved again, with the attributes it adds, has the same look as the style it was', () => {
  // The six data styles of cachedValue.ods, as the file has them (a) and as LibreOffice saved them (b).
  const pairs: readonly (readonly [string, string])[] = [
    [dataStyleOf('a0', '<number:number number:decimal-places="2" number:min-integer-digits="1"/>'),
      dataStyleOf('b0', '<number:number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1"/>')],
    [dataStyleOf('a1', '<number:number number:decimal-places="2" number:min-integer-digits="1"/><number:text>%</number:text>', 'number:percentage-style'),
      dataStyleOf('b1', '<number:number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1"/><number:text>%</number:text>', 'number:percentage-style')],
    [dataStyleOf('a2', '<number:number number:decimal-places="0" number:min-integer-digits="1"/><number:text>%</number:text>', 'number:percentage-style'),
      dataStyleOf('b2', '<number:number number:decimal-places="0" number:min-decimal-places="0" number:min-integer-digits="1"/><number:text>%</number:text>', 'number:percentage-style')],
    [dataStyleOf('a3', '<number:scientific-number number:decimal-places="2" number:min-integer-digits="1" number:min-exponent-digits="3"/>'),
      dataStyleOf('b3', '<number:scientific-number number:decimal-places="2" number:min-decimal-places="2" number:min-integer-digits="1" number:min-exponent-digits="3" number:exponent-interval="1" number:forced-exponent-sign="true"/>')],
    [dataStyleOf('a4', '<number:fraction number:min-integer-digits="0" number:min-numerator-digits="1" number:min-denominator-digits="1"/>'),
      dataStyleOf('b4', `<number:fraction xmlns:loext="${LOEXT}" number:min-integer-digits="0" number:min-numerator-digits="1" loext:max-numerator-digits="1" number:min-denominator-digits="1" number:max-denominator-value="9"/>`)],
    [currencyOf('a5', ''), currencyOf('b5', ' number:min-decimal-places="2"')],
  ];
  const model = onDataStyles(pairs.flat().join(''), pairs.flatMap((_, k) => [`a${k}`, `b${k}`]));
  pairs.forEach((_, k) => {
    const a = cellOf(model, 0, 1, 2 * k + 1)!.format!;
    const b = cellOf(model, 0, 1, 2 * k + 2)!.format!;
    // The reader keeps what each file says, and the two are one number format.
    assert.notEqual(a.numberFormat, b.numberFormat, `pair ${k}: the reader writes down the attributes LibreOffice adds`);
    assert.ok(sameLook(a, b), `pair ${k}: ${a.numberFormat} and ${b.numberFormat} are one number format`);
  });
});

test('14.64: an attribute LibreOffice writes whose value is not what the code says changes what is shown, and the two ODS data styles stay different', () => {
  const styles = dataStyleOf('two', '<number:number number:decimal-places="2" number:min-integer-digits="1"/>')
    // 0.0#: one decimal always, the second when it is not zero.
    + dataStyleOf('one', '<number:number number:decimal-places="2" number:min-decimal-places="1" number:min-integer-digits="1"/>')
    + dataStyleOf('science', '<number:scientific-number number:decimal-places="2" number:min-integer-digits="1" number:min-exponent-digits="2"/>')
    // ##0.00E+00: the exponent a multiple of 3.
    + dataStyleOf('engineering', '<number:scientific-number number:decimal-places="2" number:min-integer-digits="1" number:min-exponent-digits="2" number:exponent-interval="3"/>')
    // 1.50E00: no sign on the exponent.
    + dataStyleOf('unsigned', '<number:scientific-number number:decimal-places="2" number:min-integer-digits="1" number:min-exponent-digits="2" number:forced-exponent-sign="false"/>')
    + dataStyleOf('halves', '<number:fraction number:min-integer-digits="0" number:min-numerator-digits="1" number:min-denominator-digits="1"/>')
    // A denominator of at most 5.
    + dataStyleOf('fifths', '<number:fraction number:min-integer-digits="0" number:min-numerator-digits="1" number:min-denominator-digits="1" number:max-denominator-value="5"/>');
  const model = onDataStyles(styles, ['two', 'one', 'science', 'engineering', 'unsigned', 'halves', 'fifths']);
  const formatAt = (column: number) => cellOf(model, 0, 1, column)!.format!;
  for (const [a, b] of [[1, 2], [3, 4], [3, 5], [6, 7]] as const) {
    assert.ok(!sameLook(formatAt(a), formatAt(b)), `${formatAt(a).numberFormat} and ${formatAt(b).numberFormat} stay different`);
  }
});

// ---------------------------------------------------------------------------
// A fraction with no integer part (round 7, 14.64: "Any two codes that can show one value differently
// stay different."). A number:fraction element that names no number:min-integer-digits shows the
// whole value as a fraction: LibreOffice 26.2 shows 1.5 as "3/2" on such an element (the data style
// it writes for the code "?/?") and as "1 1/2" on one that names number:min-integer-digits="0" (the
// data style it writes for "# ?/?"), so the two are two number formats (measured,
// review-shots/s14-e-round7.md).

test('an ODS fraction that names no integer digits has no integer part, "?/?", as LibreOffice shows it, and it is not "# ?/?"', () => {
  const styles = dataStyleOf('improper', '<number:fraction number:min-numerator-digits="1" number:min-denominator-digits="1"/>')
    + dataStyleOf('mixed', '<number:fraction number:min-integer-digits="0" number:min-numerator-digits="1" number:min-denominator-digits="1"/>')
    + dataStyleOf('quarters', '<number:fraction number:min-numerator-digits="1" number:denominator-value="4"/>')
    + dataStyleOf('mixedQuarters', '<number:fraction number:min-integer-digits="0" number:min-numerator-digits="1" number:denominator-value="4"/>')
    // A grouping with no integer part to group is written down, so nothing the file says is lost.
    + dataStyleOf('grouped', '<number:fraction number:grouping="true" number:min-numerator-digits="1" number:min-denominator-digits="1"/>')
    // The data style LibreOffice writes for "?/?" when it saves a file.
    + dataStyleOf('saved', `<number:fraction xmlns:loext="${LOEXT}" number:min-numerator-digits="1" loext:max-numerator-digits="1" number:min-denominator-digits="1" number:max-denominator-value="9"/>`);
  const model = onDataStyles(styles, ['improper', 'mixed', 'quarters', 'mixedQuarters', 'grouped', 'saved']);
  const formatAt = (column: number) => cellOf(model, 0, 1, column)!.format!;
  assert.equal(formatAt(1).numberFormat, '?/?');
  assert.equal(formatAt(2).numberFormat, '# ?/?');
  assert.equal(formatAt(3).numberFormat, '?/4');
  assert.equal(formatAt(4).numberFormat, '# ?/4');
  assert.equal(formatAt(5).numberFormat, '?/? {fraction.grouping="true"}');
  assert.ok(!sameLook(formatAt(1), formatAt(2)), '"?/?" shows 1.5 as 3/2 and "# ?/?" as 1 1/2');
  assert.ok(!sameLook(formatAt(3), formatAt(4)), '"?/4" shows 1.5 as 6/4 and "# ?/4" as 1 2/4');
  assert.ok(!sameLook(formatAt(1), formatAt(5)), 'a grouping written down stays a part');
  // The style LibreOffice saves for "?/?" is the same number format as the one it was.
  assert.ok(sameLook(formatAt(1), formatAt(6)), `${formatAt(1).numberFormat} and ${formatAt(6).numberFormat}`);
});

// ---------------------------------------------------------------------------
// A formula that uses another document (the owner's answer of 2026-12-25, 14.69, and of 2026-12-27 to
// its review): an ODS keeps the whole address, of:=['file:///tmp/a/Budget2025.ods'#$Sheet1.A1]*2, and
// is read with the file name only, so the same workbook in another folder is not a change.

test('14.69: an ODS formula that uses another workbook is read with its file name only: one folder or another is one formula, another file is another', () => {
  const linking = (address: string) => readOds(buildOds({
    tables: [{ name: 'Sheet1', rows: row(cell(`table:formula="of:=[&apos;${address}&apos;#$Sheet1.A1]*2" office:value-type="float" office:value="42"`)) }],
  }), 'l.ods');
  const formula = (address: string) => cellOf(linking(address), 0, 1, 1)!.formula;
  assert.equal(formula('file:///tmp/a/Budget2025.ods'), "of:=['Budget2025.ods'#$Sheet1.A1]*2");
  assert.equal(formula('file:///tmp/b/Budget2025.ods'), "of:=['Budget2025.ods'#$Sheet1.A1]*2");
  assert.equal(formula('file:///tmp/a/Budget2026.ods'), "of:=['Budget2026.ods'#$Sheet1.A1]*2");
  // The value beside it is the one the file stored, and the cell is otherwise read as before.
  assert.deepEqual(cellOf(linking('file:///tmp/a/Budget2025.ods'), 0, 1, 1)!.value, { kind: 'number', number: 42 });
  // A repeated cell keeps the same formula in every column, and a sheet's name in apostrophes stays as written.
  const repeated = readOds(buildOds({
    tables: [{ name: 'S', rows: row(cell('table:number-columns-repeated="3" table:formula="of:=[&apos;file:///x/B.ods&apos;#$S.A1]+[$&apos;Sheet 2&apos;.A1]"')) }],
  }), 'r.ods');
  assert.deepEqual([1, 2, 3].map((column) => cellOf(repeated, 0, 1, column)!.formula), Array(3).fill("of:=['B.ods'#$S.A1]+[$'Sheet 2'.A1]"));
});

// ---------------------------------------------------------------------------
// The copy of a linked workbook's sheet (the owner's answer of 2026-12-27, 14.77): LibreOffice keeps
// it as one more table, named with the link's address and the sheet's name, and never shows it as a
// sheet; it tells that table by its name alone (sc/source/filter/xml/xmltabi.cxx,
// lcl_isExternalRefCache). The tables below are the shapes LibreOffice 26.2 writes.

/** The copy LibreOffice 26.2 wrote for a formula that links to Budget2025.ods, with the cells given. */
const linkedCopy = (rows: string, name = "'file:///tmp/a/Budget2025.ods'#Sheet1") =>
  `<table:table table:name="${name.replaceAll("'", '&apos;')}" table:print="false" table:style-name="ta_extref">`
  + '<table:table-source xlink:type="simple" xlink:href="../a/Budget2025.ods" table:table-name="Sheet1" table:filter-name="calc8" table:mode="copy-results-only"/>'
  + `<table:table-column/>${rows}</table:table>`;
/** A content.xml whose spreadsheet holds the tables given, as they are written. */
const spreadsheetOf = (...tables: readonly string[]) => `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NS_ODS} office:version="1.2">`
  + `<office:body><office:spreadsheet>${tables.join('')}</office:spreadsheet></office:body></office:document-content>`;
/** An ordinary sheet named `name` that holds one string in A1. */
const sheetWith = (name: string, text: string, rows = '') =>
  `<table:table table:name="${name.replaceAll('&', '&amp;').replaceAll("'", '&apos;')}">${row(cell('office:value-type="string"', shown(text)))}${rows}</table:table>`;
const sheetsOf = (model: SheetModel) => model.workbook.sheets.map((sheet) => [sheet.position, sheet.name, sheet.cells.length]);

test('14.77: the copy LibreOffice keeps of a linked workbook\'s sheet is no sheet, and the formula that uses the link and its result are read as always', () => {
  // The file LibreOffice 26.2 wrote: Sheet1 links to Budget2025.ods, Later is an ordinary sheet, and
  // the copy of Budget2025's Sheet1 comes last. LibreOffice opens it with two sheets.
  const model = readOds(buildOds({
    contentXml: spreadsheetOf(
      '<table:table table:name="Sheet1" table:style-name="ta1"><table:table-column table:style-name="co1" table:default-cell-style-name="Default"/>'
        + row(cell('table:formula="of:=[&apos;file:///tmp/a/Budget2025.ods&apos;#$Sheet1.A1]*2" office:value-type="float" office:value="20"', shown('20')))
        + row(cell('office:value-type="string"', shown('after'))) + '</table:table>',
      sheetWith('Later', 'later sheet'),
      linkedCopy(row(cell('table:style-name="ce1" office:value-type="float" office:value="10"', shown('10')))),
    ),
  }), 'main.ods');
  assert.deepEqual(sheetsOf(model), [[1, 'Sheet1', 2], [2, 'Later', 1]]);
  assert.deepEqual(cellOf(model, 0, 1, 1), {
    row: 1, column: 1, value: { kind: 'number', number: 20 }, formula: "of:=['Budget2025.ods'#$Sheet1.A1]*2",
  });
  // Its cells are not counted: a copy of more cells than the limit is read, where a sheet is refused.
  const over = row(cell('table:number-columns-repeated="1000" office:value-type="float" office:value="1"'), 1_001);
  assert.equal(outcome(() => readOds(buildOds({ contentXml: spreadsheetOf(sheetWith('S', 'a', over)) }), 'big.ods')),
    MESSAGES.spreadsheetTooManyCells(1_001_001, LIMITS.fileCells));
  assert.deepEqual(sheetsOf(readOds(buildOds({ contentXml: spreadsheetOf(sheetWith('S', 'a'), linkedCopy(over)) }), 'big.ods')), [[1, 'S', 1]]);
  // Nor are its sheets: a file of LIMITS.sheetCount sheets and one copy is inside the limit.
  const sheets = Array.from({ length: LIMITS.sheetCount }, (_, k) => sheetWith(`S${k + 1}`, 'x'));
  assert.equal(readOds(buildOds({ contentXml: spreadsheetOf(...sheets, linkedCopy('')) }), 'many.ods').workbook.sheets.length, LIMITS.sheetCount);
  // Nothing inside it is read: a number cell with no number, damaged in a sheet, is passed over.
  assert.deepEqual(sheetsOf(readOds(buildOds({ contentXml: spreadsheetOf(sheetWith('S', 'a'), linkedCopy(row(cell('office:value-type="float"')))) }), 'x.ods')), [[1, 'S', 1]]);
  // The bounds of the XML still hold inside it: nesting deeper than the limit is unsafe.
  const deep = `${'<text:span>'.repeat(LIMITS.xmlMaxDepth + 4)}${'</text:span>'.repeat(LIMITS.xmlMaxDepth + 4)}`;
  assert.equal(outcome(() => readOds(buildOds({ contentXml: spreadsheetOf(sheetWith('S', 'a'), linkedCopy(row(cell('', deep)))) }), 'deep.ods')), UNSAFE);
});

test('14.77: a sheet linked with Insert Sheet from File has an ordinary name and is read, beside the copy of a link, which is not', () => {
  // LibreOffice 26.2 wrote the linked sheet with a table:table-source and showed it as a sheet.
  const linked = '<table:table table:name="Linked" table:style-name="ta1">'
    + '<table:table-source xlink:type="simple" xlink:href="../a/Budget2025.ods" table:table-name="Sheet1" table:filter-name="calc8"/>'
    + '<table:table-column table:style-name="co1" table:number-columns-repeated="2" table:default-cell-style-name="Default"/>'
    + row(cell('office:value-type="float" office:value="10"', shown('10')) + cell('office:value-type="string"', shown('Budget'))) + '</table:table>';
  const model = readOds(buildOds({
    contentXml: spreadsheetOf(sheetWith('Sheet1', 'first'), linked, sheetWith('After', 'after sheet'), linkedCopy(row(cell('office:value-type="float" office:value="10"')))),
  }), 'linked.ods');
  assert.deepEqual(sheetsOf(model), [[1, 'Sheet1', 1], [2, 'Linked', 2], [3, 'After', 1]]);
  assert.deepEqual(model.workbook.sheets[1]!.cells.map((c) => c.value), [{ kind: 'number', number: 10 }, { kind: 'text', text: 'Budget' }]);
});

test('14.77: an ordinary sheet after the copy of a link keeps its own position and its own data area', () => {
  // The copy first (a file LibreOffice opens with Sheet1 and Later), with a data area of 10 rows and 10 columns.
  const copy = linkedCopy(row(cell('office:value-type="float" office:value="1" table:number-columns-repeated="10"'), 10));
  // Sheet1's data area is A1 alone, so its formatted empty cell in B1 is no cell (14.48), whatever the copy holds.
  const sheet1 = '<table:table table:name="Sheet1">'
    + row(cell('office:value-type="string"', shown('one')) + cell('table:style-name="Bold"')) + '</table:table>';
  const model = readOds(buildOds({
    contentXml: spreadsheetOf(copy, sheet1, sheetWith('Later', 'later')).replace('<office:body>', '<office:automatic-styles><style:style style:name="Bold" style:family="table-cell"><style:text-properties fo:font-weight="bold"/></style:style></office:automatic-styles><office:body>'),
  }), 'first.ods');
  assert.deepEqual(sheetsOf(model), [[1, 'Sheet1', 1], [2, 'Later', 1]]);
  assert.deepEqual(model.workbook.sheets[0]!.range, { rows: 1, columns: 1 });
});

test('14.77: a sheet whose name has an apostrophe or a "#" in another form is an ordinary sheet; LibreOffice\'s own rule tells the copies', () => {
  // Each name was put in a file LibreOffice 26.2 opened: these it showed as sheets...
  const shownNames = ["It's #1", "'Sheet'#1", "'abc:///x.ods'#Sheet1", "'file:///x.ods'#", "'file:///x#y.ods'#S", "'file:///x.ods'",
    "file:///x.ods'#S", "'#Sheet1", "''#Sheet1", "#1",
    // ... these too, because LibreOffice passes over "file:" as "file://" and "ftp:" as "ftp://", seven and six characters.
    "'file:'#Sheet1", "'ftp:'#S", "'ftp:x'#S"];
  // ... and these it kept as copies of a link: any scheme it knows, in any case, an apostrophe in the
  // address, and a "#" in the sheet's name.
  const copies = ["'https://example.com/b.ods'#Sheet1", "'FILE:///tmp/x.ods'#Sheet1", "'file:///x.ods'#S#2", "'file:///it's.ods'#S",
    "'private:factory/x'#S", "'staroffice:x'#S", "'ftp:xy'#S"];
  const model = readOds(buildOds({
    contentXml: spreadsheetOf(...[...shownNames, ...copies].map((name, k) => (k < shownNames.length ? sheetWith(name, `sheet ${k + 1}`) : linkedCopy('', name)))),
  }), 'names.ods');
  assert.deepEqual(model.workbook.sheets.map((sheet) => sheet.name), shownNames);
  assert.deepEqual(model.workbook.sheets.map((sheet) => sheet.position), shownNames.map((_, k) => k + 1));
  // A copy's name on a table with no table:table-source is a copy too: LibreOffice goes by the name alone.
  const bare = `<table:table table:name="&apos;file:///tmp/a/B.ods&apos;#Sheet1">${row(cell('office:value-type="string"', shown('cached')))}</table:table>`;
  assert.deepEqual(sheetsOf(readOds(buildOds({ contentXml: spreadsheetOf(sheetWith('S', 'a'), bare) }), 'bare.ods')), [[1, 'S', 1]]);
});
