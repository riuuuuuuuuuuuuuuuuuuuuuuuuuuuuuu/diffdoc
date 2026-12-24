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
