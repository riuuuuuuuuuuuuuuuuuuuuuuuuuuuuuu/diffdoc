// Compile-time checks for the change card. `npm run typecheck` fails if a
// line marked @ts-expect-error stops being an error, or a valid card stops
// compiling. Nothing here runs.

import type { ChangeCard, GroupId } from './change.ts';
import type { Raster } from './file.ts';

declare const crop: Raster;

// Valid cards, one per kind of rule.
export const valid: ChangeCard[] = [
  {
    type: 'Modified', label: 'Text changed', contentType: 'Text', significance: 'Major',
    location: { kind: 'line', line: 1 }, oldValue: 'Hello world', newValue: 'Hello everyone',
    detail: { words: [{ op: 'same', text: 'Hello ' }, { op: 'removed', text: 'world' }, { op: 'added', text: 'everyone' }] },
  },
  {
    type: 'Modified', label: 'Paragraph moved', contentType: 'Text', significance: 'Major',
    location: { kind: 'line', line: 1 }, oldLocation: { kind: 'line', line: 7 },
  },
  {
    type: 'Modified', label: 'Header changed', contentType: 'Text', significance: 'Major',
    location: { kind: 'header', page: 1 }, detail: { runsThroughout: true, words: [] },
    group: 'g1' as GroupId,
  },
  {
    type: 'Modified', label: 'Image shifted', contentType: 'Image', significance: 'Major',
    location: { kind: 'wholeFile' }, detail: { dx: 40, dy: 25 },
  },
  {
    type: 'Removed', label: 'Area removed', contentType: 'Image', significance: 'Major',
    location: { kind: 'area', area: 1, position: 'bottom left' },
    detail: { box: { x: 90, y: 413, width: 120, height: 113 }, crops: { old: crop, new: crop } },
  },
  {
    type: 'Modified', label: 'Text changed', contentType: 'Text', significance: 'Major',
    location: { kind: 'svgElement', path: [{ tag: 'text', id: 'caption' }] },
    detail: { words: [{ op: 'removed', text: '1' }, { op: 'added', text: '2' }] },
    markers: ['Read from a scan'],
  },
];

export const invalid: ChangeCard[] = [
  // @ts-expect-error: not a label in SPEC section 3
  { type: 'Modified', label: 'File size changed', contentType: 'Metadata', significance: 'Minor', location: { kind: 'wholeFile' } },
  // @ts-expect-error: Paragraph added is Added, not Modified
  { type: 'Modified', label: 'Paragraph added', contentType: 'Text', significance: 'Major', location: { kind: 'line', line: 3 } },
  // @ts-expect-error: every change has a location (section 5)
  { type: 'Added', label: 'Paragraph added', contentType: 'Text', significance: 'Major' },
  // @ts-expect-error: Image scaled is a whole-file change, not a page location
  { type: 'Modified', label: 'Image scaled', contentType: 'Image', significance: 'Major', location: { kind: 'page', page: 1 }, detail: { percent: 125 } },
  // @ts-expect-error: SVG element is for attributes, styles and geometry; text is Text (section 4)
  { type: 'Modified', label: 'Text changed', contentType: 'SVG element', significance: 'Major', location: { kind: 'svgElement', path: [{ tag: 'text' }] }, detail: { words: [] } },
  // @ts-expect-error: a move must link the old position (locked decision 1)
  { type: 'Modified', label: 'Page moved', contentType: 'Page', significance: 'Major', location: { kind: 'page', page: 2 } },
  // @ts-expect-error: an Added change has no old value
  { type: 'Added', label: 'Heading added', contentType: 'Text', significance: 'Major', location: { kind: 'line', line: 1 }, oldValue: 'x' },
  // @ts-expect-error: Formatting changed must name the property
  { type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor', location: { kind: 'line', line: 5 } },
  // @ts-expect-error: area positions come from the 3.8 grid
  { type: 'Added', label: 'Area added', contentType: 'Image', significance: 'Major', location: { kind: 'area', area: 1, position: 'upper right' }, detail: { box: { x: 0, y: 0, width: 1, height: 1 }, crops: { old: crop, new: crop } } },
  // @ts-expect-error: Page count is a file detail, not a change (3.5)
  { type: 'Modified', label: 'Page count changed', contentType: 'Page', significance: 'Major', location: { kind: 'wholeFile' } },
];
