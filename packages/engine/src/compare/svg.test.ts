// The SVG comparer (Stage 6 Part J, SPEC 3.9, decision 152): the source side
// of the answer key, the order the elements are matched in, the cards, the
// rules for a style against an attribute, for namespaces, for a repeated id
// and for a whole group, the cancel signal and the worst case.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compareFiles } from '../compare.ts';
import { readSvg } from '../readers/svg/read.ts';
import { compareSvg } from './svg.ts';
import { formatLocation } from '../model/location.ts';
import type { ChangeCard } from '../model/change.ts';
import type { SvgModel } from '../model/picture.ts';

const wrap = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">${body}</svg>`;
const bytes = (body: string) => new TextEncoder().encode(wrap(body));
const model = (body: string): SvgModel => readSvg(bytes(body), 'a.svg');
const compare = (oldBody: string, newBody: string): ChangeCard[] => compareSvg(model(oldBody), model(newBody)).cards;
const where = (cards: readonly ChangeCard[]): string[] =>
  cards.map((card) => `${card.label} @ ${formatLocation(card.location)}`);
/** The answer key's file, read as the model the comparer sees. */
const key = (id: string, name: 'old.svg' | 'new.svg'): SvgModel => {
  const file = new URL(`../../../../answer-key/pairs/${id}/${name}`, import.meta.url);
  return readSvg(new Uint8Array(readFileSync(file)), name);
};

const BASE = '<rect id="background" x="0" y="0" width="400" height="300" fill="#ffffff"/>'
  + '<g id="logo"><rect id="badge" x="40" y="40" width="120" height="80" fill="#1e6fd9"/>'
  + '<circle id="dot" cx="300" cy="80" r="40" fill="#e0a100"/></g>'
  + '<text id="caption" x="260" y="250" font-size="24">Version 1</text>';

// ---- The answer key ----

test('svg-01: a colour changed is one Element changed that names the fill', () => {
  const cards = compareSvg(key('svg-01-colour-changed', 'old.svg'), key('svg-01-colour-changed', 'new.svg')).cards;
  assert.equal(cards.length, 1);
  assert.deepEqual(cards[0], {
    type: 'Modified', label: 'Element changed', contentType: 'SVG element', significance: 'Major',
    location: { kind: 'svgElement', path: [{ tag: 'g', id: 'logo' }, { tag: 'rect', id: 'badge' }] },
    oldValue: '#1e6fd9', newValue: '#d93a1e',
    detail: { changed: [{ kind: 'attribute', name: 'fill', oldValue: '#1e6fd9', newValue: '#d93a1e' }] },
  });
  assert.equal(formatLocation(cards[0]!.location), 'g#logo › rect#badge');
});

test('svg-02: a shape added is one Element added', () => {
  const cards = compareSvg(key('svg-02-shape-added', 'old.svg'), key('svg-02-shape-added', 'new.svg')).cards;
  assert.equal(cards.length, 1);
  assert.equal(cards[0]!.label, 'Element added');
  assert.equal(cards[0]!.type, 'Added');
  assert.equal(formatLocation(cards[0]!.location), 'g#logo › ellipse');
  assert.equal(cards[0]!.newValue, '<ellipse cx="300" cy="190" rx="40" ry="20" fill="#444444"/>');
});

test('svg-03: a source reordered is one Element moved, and the siblings that shifted are not reported', () => {
  const cards = compareSvg(key('svg-03-source-reordered', 'old.svg'), key('svg-03-source-reordered', 'new.svg')).cards;
  assert.equal(cards.length, 1, 'only the element that broke the order is a move');
  assert.equal(cards[0]!.label, 'Element moved');
  assert.equal(formatLocation(cards[0]!.location), 'g#logo › circle#dot');
  assert.equal(cards[0]!.oldValue, 'child 2 of g#logo');
  assert.equal(cards[0]!.newValue, 'child 4 of g#logo');
});

test('svg-04: a text edited is one Text changed', () => {
  const cards = compareSvg(key('svg-04-text-edited', 'old.svg'), key('svg-04-text-edited', 'new.svg')).cards;
  assert.equal(cards.length, 1);
  assert.equal(cards[0]!.label, 'Text changed');
  assert.equal(cards[0]!.contentType, 'Text');
  assert.equal(formatLocation(cards[0]!.location), 'text#caption');
  assert.equal(cards[0]!.oldValue, 'Version 1');
  assert.equal(cards[0]!.newValue, 'Version 2');
  assert.deepEqual(cards[0]!.detail, {
    words: [{ op: 'same', text: 'Version ' }, { op: 'removed', text: '1' }, { op: 'added', text: '2' }],
  });
});

test('svg-05: a shape moved on the canvas is one Element moved', () => {
  const cards = compareSvg(key('svg-05-shape-moved', 'old.svg'), key('svg-05-shape-moved', 'new.svg')).cards;
  assert.equal(cards.length, 1);
  assert.equal(cards[0]!.label, 'Element moved');
  assert.equal(formatLocation(cards[0]!.location), 'g#logo › circle#dot');
  assert.equal(cards[0]!.oldValue, 'cx=300 cy=80');
  assert.equal(cards[0]!.newValue, 'cx=300 cy=160');
});

test('the answer key pairs are scored by the full comparison, with the same cards', async () => {
  for (const id of ['svg-01-colour-changed', 'svg-02-shape-added', 'svg-03-source-reordered', 'svg-04-text-edited', 'svg-05-shape-moved']) {
    const outcome = await compareFiles(
      { name: 'old.svg', bytes: new Uint8Array(readFileSync(new URL(`../../../../answer-key/pairs/${id}/old.svg`, import.meta.url))) },
      { name: 'new.svg', bytes: new Uint8Array(readFileSync(new URL(`../../../../answer-key/pairs/${id}/new.svg`, import.meta.url))) },
    );
    assert.equal(outcome.kind, 'result', id);
    if (outcome.kind !== 'result') continue;
    assert.equal(outcome.changes.length, 1, id);
  }
});

// ---- The order the elements are matched in ----

test('a rect removed and a different rect added in the same gap are two cards, not one changed element', () => {
  const cards = compare(
    '<g id="g"><rect id="keep" x="0" y="0" width="10" height="10" fill="#111111"/>'
    + '<rect x="50" y="50" width="20" height="20" fill="#123456"/></g>',
    '<g id="g"><rect id="keep" x="0" y="0" width="10" height="10" fill="#111111"/>'
    + '<rect x="50" y="50" width="30" height="40" fill="#654321"/></g>');
  assert.deepEqual(where(cards), ['Element added @ g#g › rect (2nd)', 'Element removed @ g#g › rect (2nd)']);
  assert.equal(cards[0]!.type, 'Added');
  assert.equal(cards[1]!.type, 'Removed');
});

test('an element with no id whose fill changed is still one Element changed', () => {
  const cards = compare('<rect x="10" y="10" width="20" height="20" fill="#123456"/>',
    '<rect x="10" y="10" width="20" height="20" fill="#654321"/>');
  assert.deepEqual(where(cards), ['Element changed @ rect']);
  assert.equal(cards[0]!.oldValue, '#123456');
  assert.equal(cards[0]!.newValue, '#654321');
});

test('an element with no id that moves and changes its fill is one move and one change in one group', () => {
  const cards = compare('<circle cx="300" cy="80" r="40" fill="#123456"/>',
    '<circle cx="300" cy="160" r="40" fill="#654321"/>');
  assert.deepEqual(where(cards), ['Element moved @ circle', 'Element changed @ circle']);
  assert.equal(cards[0]!.oldValue, 'cx=300 cy=80');
  assert.equal(cards[0]!.newValue, 'cx=300 cy=160');
  assert.equal(cards[1]!.oldValue, '#123456');
  assert.equal(cards[1]!.newValue, '#654321');
  assert.ok(cards[0]!.group);
  assert.equal(cards[0]!.group, cards[1]!.group);
});

test('a new rect inserted before an unchanged rect is one Element added and nothing else', () => {
  const old = '<rect x="10" y="10" width="20" height="20" fill="#123456"/>';
  const added = '<rect x="1" y="1" width="5" height="5" fill="#654321"/>';
  const cards = compare(old, added + old);
  assert.deepEqual(where(cards), ['Element added @ rect']);
  assert.equal(cards[0]!.type, 'Added');
});

test('an element with no id whose fill changed is one Element changed, not an added and a removed', () => {
  const cards = compare('<rect x="10" y="10" width="20" height="20" fill="#123456"/>',
    '<rect x="10" y="10" width="20" height="20" fill="#654321"/>');
  assert.deepEqual(where(cards), ['Element changed @ rect']);
  assert.equal(cards[0]!.oldValue, '#123456');
  assert.equal(cards[0]!.newValue, '#654321');
});

test('a fill change with an insert before it is one Element changed and one Element added', () => {
  const old = '<rect x="10" y="10" width="20" height="20" fill="#123456"/><rect x="40" y="10" width="20" height="20" fill="#abcdef"/>';
  const neu = '<rect x="1" y="1" width="5" height="5" fill="#654321"/><rect x="10" y="10" width="20" height="20" fill="#123456"/>'
    + '<rect x="40" y="10" width="20" height="20" fill="#fedcba"/>';
  const cards = compare(old, neu);
  assert.deepEqual(where(cards), ['Element added @ rect', 'Element changed @ rect (3rd)']);
  assert.equal(cards[1]!.oldValue, '#abcdef');
  assert.equal(cards[1]!.newValue, '#fedcba');
});

test('two identical siblings, one removed, is one Element removed', () => {
  const twin = '<rect x="10" y="10" width="20" height="20" fill="#123456"/>';
  const cards = compare(twin + twin, twin);
  assert.deepEqual(where(cards), ['Element removed @ rect (2nd)']);
  assert.equal(cards[0]!.type, 'Removed');
});

// ---- The cards ----

test('the same file gives no cards', () => {
  assert.deepEqual(compare(BASE, BASE), []);
});

test('the order the attributes are written in is not a change', () => {
  const one = '<rect id="a" x="10" y="10" width="20" height="20" fill="#123456" stroke="#000000"/>';
  const two = '<rect stroke="#000000" fill="#123456" height="20" width="20" y="10" x="10" id="a"/>';
  assert.deepEqual(compare(one, two), []);
});

test('a style property equal to the attribute it replaces is not a change (decision 138)', () => {
  assert.deepEqual(compare('<rect id="a" fill="red"/>', '<rect id="a" style="fill:red"/>'), []);
  assert.deepEqual(compare('<rect id="a" style="fill:red"/>', '<rect id="a" fill="red"/>'), []);
  // A style that says something else is a change.
  const cards = compare('<rect id="a" fill="red"/>', '<rect id="a" style="fill:blue"/>');
  assert.deepEqual(where(cards), ['Element changed @ rect#a']);
  assert.equal(cards[0]!.oldValue, 'red');
  assert.equal(cards[0]!.newValue, 'blue');
});

test('a change of prefix alone is not a change', () => {
  const plain = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect id="a" x="10" fill="#123456"/></svg>';
  const prefixed = '<svg:svg xmlns:svg="http://www.w3.org/2000/svg" width="400" height="300"><svg:rect id="a" x="10" fill="#123456"/></svg:svg>';
  const plainModel = readSvg(new TextEncoder().encode(plain), 'a.svg');
  const prefixedModel = readSvg(new TextEncoder().encode(prefixed), 'a.svg');
  assert.deepEqual(compareSvg(plainModel, prefixedModel).cards, []);
  assert.deepEqual(compareSvg(prefixedModel, plainModel).cards, []);
});

test('a namespace declaration is not compared', () => {
  const named = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect id="a" x="10" fill="#123456"/></svg>';
  const plain = '<svg width="400" height="300"><rect id="a" x="10" fill="#123456"/></svg>';
  assert.deepEqual(compareSvg(readSvg(new TextEncoder().encode(named), 'a.svg'), readSvg(new TextEncoder().encode(plain), 'a.svg')).cards, []);
});

test('a whole group added is one card, and its children are not listed again', () => {
  const cards = compare('<g id="logo"><rect id="badge" x="40" y="40" width="120" height="80"/></g>',
    '<g id="logo"><rect id="badge" x="40" y="40" width="120" height="80"/><g id="new"><circle r="5" fill="#000"/></g></g>');
  assert.deepEqual(where(cards), ['Element added @ g#logo › g#new']);
});

test('a whole group removed is one card, and its children are not listed again', () => {
  const cards = compare('<g id="logo"><rect id="badge" x="40" y="40" width="120" height="80"/><g id="new"><circle r="5" fill="#000"/></g></g>',
    '<g id="logo"><rect id="badge" x="40" y="40" width="120" height="80"/></g>');
  assert.deepEqual(where(cards), ['Element removed @ g#logo › g#new']);
});

test('the root element is compared like any other, at "svg"', () => {
  const cards = compare('<rect id="a" x="10" fill="#123456"/>', '<rect id="a" x="10" fill="#123456"/>');
  assert.deepEqual(cards, []);
  const root = model('<rect id="a" x="10" fill="#123456"/>');
  const wider = model('<rect id="a" x="10" fill="#123456"/>');
  assert.equal(wider.root.tag, 'svg');
  const changed = compareSvg(root, readSvg(new TextEncoder().encode(
    '<svg xmlns="http://www.w3.org/2000/svg" width="500" height="300"><rect id="a" x="10" fill="#123456"/></svg>'), 'a.svg')).cards;
  assert.deepEqual(where(changed), ['Element changed @ svg']);
  assert.equal(changed[0]!.oldValue, '400');
  assert.equal(changed[0]!.newValue, '500');
});

test('an element that moves and changes is two cards in one group', () => {
  const cards = compare('<rect id="a" x="10" y="10" width="20" height="20" fill="#123456"/>',
    '<rect id="a" x="10" y="90" width="20" height="20" fill="#654321"/>');
  assert.equal(cards.length, 2);
  assert.deepEqual(where(cards), ['Element moved @ rect#a', 'Element changed @ rect#a']);
  assert.equal(cards[0]!.group, cards[1]!.group);
  assert.ok(cards[0]!.group);
});

test('an element with no id is written with its place among its siblings', () => {
  const cards = compare('<path d="M 0 0"/><path d="M 1 1"/>', '<path d="M 0 0"/><path d="M 2 2"/>');
  assert.deepEqual(where(cards), ['Element changed @ path (2nd)']);
});

test('the text of a title, a desc and a style element is compared', () => {
  assert.deepEqual(where(compare('<title>Hello</title>', '<title>Hello</title>')), []);
  assert.deepEqual(where(compare('<title>Hello</title>', '<title>Goodbye</title>')), ['Text changed @ title']);
  assert.deepEqual(where(compare('<desc>Hello</desc>', '<desc>Goodbye</desc>')), ['Text changed @ desc']);
  assert.deepEqual(where(compare('<style>.a{fill:red}</style>', '<style>.a{fill:red}</style>')), []);
  assert.deepEqual(where(compare('<style>.a{fill:red}</style>', '<style>.a{fill:blue}</style>')), ['Text changed @ style']);
});

test('a repeated id is matched in order, and the later copy is the one reported', () => {
  const old = '<g id="g"><rect id="dot" x="0" y="0" fill="#123456"/><rect id="dot" x="50" y="0" fill="#123456"/></g>';
  const neu = '<g id="g"><rect id="dot" x="0" y="0" fill="#123456"/><rect id="dot" x="50" y="0" fill="#654321"/></g>';
  const cards = compare(old, neu);
  assert.equal(cards.length, 1);
  assert.deepEqual(where(cards), ['Element changed @ g#g › rect#dot (2nd)']);
});

// ---- The cancel signal and the worst case ----

test('the cancel signal stops the comparison', () => {
  const old = model('<rect id="a" x="10" y="10" width="20" height="20"/>');
  const neu = model('<rect id="a" x="10" y="90" width="20" height="20"/>');
  assert.throws(() => compareSvg(old, neu, {}, () => {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }), /aborted/);
});

test('an aborted comparison of a pair of files stops with the abort', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(compareFiles(
    { name: 'old.svg', bytes: bytes('<rect id="a" x="10"/>') },
    { name: 'new.svg', bytes: bytes('<rect id="a" x="20"/>') },
    {}, { signal: controller.signal },
  ), /abort/i);
});

test('two files of 100,000 elements are compared in a sane time', () => {
  const count = 99_999; // the root is the hundred-thousandth element (LIMITS.svgMaxElements)
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    parts.push(`<rect id="r${i}" x="${i % 400}" y="${Math.floor(i / 400)}" width="1" height="1" fill="#ffffff"/>`);
  }
  const body = parts.join('');
  const oldText = wrap(body);
  const newText = wrap(body.replace('id="r500" x="100" y="1"', 'id="r500" x="101" y="1"'));
  const started = performance.now();
  const oldModel = readSvg(new TextEncoder().encode(oldText), 'old.svg');
  const newModel = readSvg(new TextEncoder().encode(newText), 'new.svg');
  const cards = compareSvg(oldModel, newModel).cards;
  const seconds = (performance.now() - started) / 1000;
  assert.equal(cards.length, 1, 'the one changed element is found');
  assert.equal(cards[0]!.label, 'Element moved');
  assert.ok(seconds < 60, `two files of 100,000 elements took ${seconds.toFixed(1)} s`);
});

// ---- The source view (VIEW-11, decision 154) ----

/** The source view of two files, as the comparer builds it. */
const source = (oldBody: string, newBody: string) => compareSvg(model(oldBody), model(newBody)).source;

/** One line of the source view, as the view shows it. */
const line = (row: { kind: string; old?: { id: string }; new?: { id: string } }, side: 'old' | 'new') =>
  (side === 'old' ? row.old : row.new);

test('the source view holds the elements of both files, in the order of the file', () => {
  const view = source(BASE, BASE);
  assert.equal(view.rows.length, 6);
  assert.deepEqual(view.rows.map((r) => line(r, 'new')?.id), [
    'svg', 'rect#background', 'g#logo', 'g#logo › rect#badge', 'g#logo › circle#dot', 'text#caption',
  ]);
  // Every row has both sides: the same element in the two files.
  assert.ok(view.rows.every((row) => row.kind === 'pair'));
});

test('a changed element is marked on both sides, and the property that changed is named', () => {
  const { cards, source: view } = compareSvg(model(BASE), model(BASE.replace('#1e6fd9', '#d93a1e')));
  assert.equal(cards.length, 1);
  const row = view.rows.find((r) => r.kind === 'pair' && r.new.id === 'g#logo › rect#badge')!;
  assert.equal(row.kind === 'pair' && row.old.mark, 'changed');
  assert.equal(row.kind === 'pair' && row.new.mark, 'changed');
  // The property that changed is on the line, so the view can mark that attribute alone.
  assert.deepEqual(row.kind === 'pair' && row.new.changed, [
    { kind: 'attribute', name: 'fill', oldValue: '#1e6fd9', newValue: '#d93a1e' },
  ]);
  // The line knows which card is about it.
  assert.deepEqual(row.kind === 'pair' && row.new.changes, [0]);
});

test('an element only one file has is marked on that side alone', () => {
  const added = source(BASE, `${BASE}<ellipse id="new" rx="5"/>`);
  const row = added.rows.find((r) => r.kind === 'new')!;
  assert.equal(row.kind, 'new');
  assert.equal(row.new.mark, 'added');
  assert.deepEqual(row.new.changes, [0]);
  const removed = source(`${BASE}<ellipse id="gone" rx="5"/>`, BASE);
  const gone = removed.rows.find((r) => r.kind === 'old')!;
  assert.equal(gone.kind, 'old');
  assert.equal(gone.old.mark, 'removed');
});

test('a moved element is marked on both sides, with the other place in words', () => {
  const { source: view } = compareSvg(model(BASE), model(BASE.replace('cy="80"', 'cy="160"')));
  const row = view.rows.find((r) => r.kind === 'pair' && r.new.id === 'g#logo › circle#dot')!;
  assert.equal(row.kind === 'pair' && row.old.mark, 'movedFrom');
  assert.equal(row.kind === 'pair' && row.new.mark, 'movedTo');
  assert.equal(row.kind === 'pair' && row.old.otherPlace, 'cx=300 cy=160');
  assert.equal(row.kind === 'pair' && row.new.otherPlace, 'cx=300 cy=80');
});

test('a text change gives the words, so the view can mark them', () => {
  const { source: view } = compareSvg(model(BASE), model(BASE.replace('Version 1', 'Version 2')));
  const row = view.rows.find((r) => r.kind === 'pair' && r.new.id === 'text#caption')!;
  assert.equal(row.kind === 'pair' && row.new.mark, 'changed');
  assert.deepEqual(row.kind === 'pair' && row.new.words, [
    { op: 'same', text: 'Version ' }, { op: 'removed', text: '1' }, { op: 'added', text: '2' },
  ]);
  assert.equal(row.kind === 'pair' && row.new.text, 'Version 2');
  assert.equal(row.kind === 'pair' && row.old.text, 'Version 1');
});
