// The look a cell really has (Stage 14 Part E round 5, the owner's answer of 2026-12-24, 14.56):
// the cell's format over its workbook's default look, less what the cell turns off, and whether
// two looks are the same. The readers' side of 14.56 (each workbook's default, and what a cell
// turns off) is tested in each reader's own tests, through these two functions.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cellLook, sameLook } from './sheetLook.ts';
import type { CellFormat } from '../model/sheet.ts';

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
