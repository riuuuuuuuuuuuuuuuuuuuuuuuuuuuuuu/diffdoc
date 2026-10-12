// Run formatting in Word files (Part B1 step 4, SPEC Stage 4 decisions 37 and 53).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readDocx } from './read.ts';
import { buildDocx, type DocxParts } from './fixture.ts';
import { compareWithUnfinishedReaders } from '../../compare.ts';
import { isTextBlock } from '../../compare/text.ts';
import type { ChangeCard } from '../../model/change.ts';

const runs = (parts: DocxParts) => readDocx(buildDocx(parts), 'a.docx').story.filter(isTextBlock).flatMap((b) =>
  b.inlines.map((i) => (i.kind === 'text' ? `${i.text}{${[
    i.format.bold && 'b', i.format.italic && 'i', i.format.underline && 'u',
    i.format.font, i.format.size !== undefined && `${i.format.size}pt`, i.format.colour,
  ].filter(Boolean).join(',')}}` : '')));
const r = (text: string, rPr = '') => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t>${text}</w:t></w:r>`;
const p = (inner: string, pStyle?: string) => `<w:p>${pStyle ? `<w:pPr><w:pStyle w:val="${pStyle}"/></w:pPr>` : ''}${inner}</w:p>`;
const DEFAULTS = '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults>';
const STYLES = DEFAULTS
  + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'
  + '<w:style w:type="paragraph" w:styleId="Strong"><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="28"/></w:rPr></w:style>'
  + '<w:style w:type="paragraph" w:styleId="Quote"><w:basedOn w:val="Strong"/><w:rPr><w:i/><w:rFonts w:ascii="Georgia"/></w:rPr></w:style>'
  + '<w:style w:type="character" w:styleId="Emph"><w:rPr><w:b/><w:u w:val="single"/></w:rPr></w:style>';

test('document defaults, paragraph style, character style and the run, later winning', () => {
  assert.deepEqual(runs({ styles: STYLES, body: [
    p(r('plain')),
    p(r('styled'), 'Strong'),
    p(r('based'), 'Quote'),
    p(r('own', '<w:sz w:val="40"/><w:color w:val="FF0000"/><w:rFonts w:ascii="Arial"/>'), 'Quote'),
    p(r('auto', '<w:color w:val="auto"/>'), 'Strong'),
    p(r('under', '<w:u w:val="double"/>') + r('not', '<w:u w:val="none"/>')),
  ].join('') }), [
    'plain{Calibri,11pt}', 'styled{b,Calibri,14pt,#1F3864}', 'based{b,i,Georgia,14pt,#1F3864}',
    'own{b,i,Arial,20pt,#FF0000}', 'auto{b,Calibri,14pt}', 'under{u,Calibri,11pt}', 'not{Calibri,11pt}',
  ]);
});

test('bold and italic are toggles: paragraph style and character style cancel out; the run is absolute', () => {
  assert.deepEqual(runs({ styles: STYLES, body: [
    p(r('both', '<w:rStyle w:val="Emph"/>'), 'Strong'),
    p(r('char', '<w:rStyle w:val="Emph"/>')),
    p(r('off', '<w:b w:val="0"/>'), 'Strong'),
    p(r('on', '<w:rStyle w:val="Emph"/><w:b/>'), 'Strong'),
  ].join('') }), ['both{u,Calibri,14pt,#1F3864}', 'char{b,u,Calibri,11pt}', 'off{Calibri,14pt,#1F3864}', 'on{b,u,Calibri,14pt,#1F3864}']);
});

test('tracked formatting changes read as accepted: the old run properties are ignored', () => {
  assert.deepEqual(runs({ styles: STYLES, body: p(r('now', '<w:i/><w:rPrChange w:id="1" w:author="a"><w:rPr><w:b/></w:rPr></w:rPrChange>')) }),
    ['now{i,Calibri,11pt}']);
});

const compare = async (oldBody: string, newBody: string) => {
  const file = (body: string) => ({ name: 'a.docx', bytes: buildDocx({ styles: STYLES, body }) });
  const outcome = await compareWithUnfinishedReaders(file(oldBody), file(newBody));
  if (outcome.kind !== 'result') throw new Error(outcome.message);
  return outcome.changes;
};
const brief = (c: ChangeCard) => c.label === 'Formatting changed' ? `${c.detail.property} "${c.detail.text}": ${c.oldValue} > ${c.newValue}` : c.label;

test('font, size and colour cards carry the property values; bold, italic and underline carry the wording (decision 37)', async () => {
  const before = p(r('The plan is final and agreed.'));
  const after = p(r('The ') + r('plan', '<w:color w:val="FF0000"/>') + r(' is ') + r('final', '<w:sz w:val="32"/>')
    + r(' and ') + r('agreed', '<w:b/><w:rFonts w:ascii="Arial"/>') + r('.'));
  assert.deepEqual((await compare(before, after)).map(brief), [
    'bold "agreed": The plan is final and agreed. > The plan is final and agreed.',
    'font "agreed": Calibri > Arial',
    'size "final": 11 pt > 16 pt',
    'colour "plan": automatic > #FF0000',
  ]);
});

test('a stretch ends where the values change: two words in two new colours are two cards', async () => {
  const cards = await compare(p(r('red blue')), p(r('red', '<w:color w:val="FF0000"/>') + r(' ') + r('blue', '<w:color w:val="0000FF"/>')));
  assert.deepEqual(cards.map(brief), ['colour "red": automatic > #FF0000', 'colour "blue": automatic > #0000FF']);
  const one = await compare(p(r('red red')), p(r('red red', '<w:color w:val="FF0000"/>')));
  assert.deepEqual(one.map(brief), ['colour "red red": automatic > #FF0000']);
});

test('formatting that is the same however it is written is no change', async () => {
  // Bold from the paragraph style in one file, from the run in the other: both bold, same size and colour.
  assert.deepEqual(await compare(p(r('Same'), 'Strong'), p(r('Same', '<w:b/><w:sz w:val="28"/><w:color w:val="1F3864"/>'))), []);
});

test('the answer-key Word files with identical formatting give no formatting cards', async () => {
  const pairs = new URL('../../../../../answer-key/pairs/', import.meta.url);
  for (const id of ['docx-01-text-edited', 'docx-08-section-added']) {
    const file = (side: string) => ({ name: `${side}.docx`, bytes: new Uint8Array(readFileSync(new URL(`${id}/${side}.docx`, pairs))) });
    const outcome = await compareWithUnfinishedReaders(file('old'), file('new'));
    assert.equal(outcome.kind, 'result');
    if (outcome.kind !== 'result') return;
    assert.deepEqual(outcome.changes.filter((c) => c.contentType === 'Formatting'), [], id);
  }
});

test('a theme font becomes its real typeface; without a theme part it keeps its slot name (decision 53)', () => {
  const themed = p(r('x', '<w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi"/>')) + p(r('y', '<w:rFonts w:ascii="Arial" w:asciiTheme="majorHAnsi"/>'));
  assert.deepEqual(runs({ styles: STYLES, theme: { major: 'Calibri Light', minor: 'Calibri' }, body: themed }),
    ['x{Calibri,11pt}', 'y{Calibri Light,11pt}']);
  assert.deepEqual(runs({ styles: STYLES, body: themed }), ['x{minorHAnsi,11pt}', 'y{majorHAnsi,11pt}']);
});

test('the theme font in one file and the same font named in the other is no change', async () => {
  const file = (rPr: string, theme?: { major: string; minor: string }) =>
    ({ name: 'a.docx', bytes: buildDocx({ ...(theme ? { theme } : {}), body: p(r('Same words', rPr)) }) });
  const outcome = await compareWithUnfinishedReaders(
    file('<w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi"/>', { major: 'Calibri Light', minor: 'Calibri' }),
    file('<w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/>'));
  assert.equal(outcome.kind, 'result');
  assert.deepEqual(outcome.kind === 'result' && outcome.changes, []);
});
