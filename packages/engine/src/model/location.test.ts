// Every location form in SPEC section 5, written out exactly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatLocation, type Location } from './location.ts';

const cases: [Location, string][] = [
  [{ kind: 'page', page: 4 }, 'Page 4'],
  [{ kind: 'underHeading', heading: '2. Timeline' }, 'Under "2. Timeline"'],
  [{ kind: 'line', line: 12 }, 'Line 12'],
  [{ kind: 'header', page: 4 }, 'Header, page 4'],
  [{ kind: 'footer', page: 4 }, 'Footer, page 4'],
  [{ kind: 'header' }, 'Header'],
  [{ kind: 'footer' }, 'Footer'],
  [{ kind: 'tableRow', table: 2, row: 5 }, 'Table 2, row 5'],
  [{ kind: 'area', area: 3, position: 'top right' }, 'Area 3 · top right'],
  [{ kind: 'svgElement', path: [{ tag: 'g', id: 'logo' }, { tag: 'path', ordinal: 2 }] }, 'g#logo › path (2nd)'],
  [{ kind: 'svgElement', path: [{ tag: 'path', ordinal: 11 }] }, 'path (11th)'],
  [{ kind: 'svgElement', path: [{ tag: 'path', ordinal: 23 }] }, 'path (23rd)'],
  [{ kind: 'wholeFile' }, 'Whole file'],
];

test('formatLocation writes every SPEC section 5 form', () => {
  for (const [location, text] of cases) assert.equal(formatLocation(location), text);
});
