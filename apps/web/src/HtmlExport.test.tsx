// Screen tests for the HTML export (Stage 9 Part C, plan decisions 5 and 11): the file the screen
// saves is checked by reading it back as a document.
// - Its change list says exactly what the screen's list says, card by card and group row by group
//   row, with a filter and a search on (text-07), with a swap group (docx-20), with an SVG group
//   (svg-08), with a detail line (md-03).
// - The safety test (decision 11 (b)): pairs whose files hold `<script>alert(1)</script>`, an
//   `onerror` attribute and a `javascript:` link (TXT, MD and an SVG with a script inside and one
//   real change, in export/fixtures/), a file name made of markup, and the answer key's
//   unsafe-04-svg-with-script (read only). The exported file has the policy inside it, no script
//   element, no event attribute, no link that leaves the file, no picture that is not PNG data, and
//   the markup is plain text in it. The browser check opens the files under the policy and proves
//   no script runs and no request is made.
//
// Every result is the real engine's, with the views the worker would build for it.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { buildDocumentView, compareFiles, type DocumentModel, type InputFile } from '@diffdoc/engine';
import { buildWordView } from '../../../packages/engine/src/view/word.ts';
import { Result, type Shown } from './Result.tsx';
import { HTML_POLICY } from './export/html.ts';

vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));
// jsdom cannot draw an SVG: the drawing the page would make is stood in for (as in Search.test.tsx).
vi.mock('./svgPair.ts', () => ({
  drawSvgPair: async () => ({
    old: { width: 512, height: 384, data: new Uint8ClampedArray(512 * 384 * 4) },
    new: { width: 512, height: 384, data: new Uint8ClampedArray(512 * 384 * 4) },
    areas: [],
    note: 'These look identical.',
  }),
}));
const saved: { name: string; text: string }[] = [];
vi.mock('./export/save.ts', async (importOriginal) => {
  const real = await importOriginal<typeof import('./export/save.ts')>();
  return { ...real, saveFile: (name: string, blob: Blob) => { void blob.text().then((text) => saved.push({ name, text })); } };
});

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

afterEach(() => { cleanup(); saved.length = 0; });

const read = (path: string) => new Uint8Array(readFileSync(path));
const keyPair = (dir: string, ext: string): [InputFile, InputFile] => [
  { name: `old.${ext}`, bytes: read(`../../answer-key/pairs/${dir}/old.${ext}`) },
  { name: `new.${ext}`, bytes: read(`../../answer-key/pairs/${dir}/new.${ext}`) },
];
const fixture = (dir: string, ext: string, names: [string, string] = [`old.${ext}`, `new.${ext}`]): [InputFile, InputFile] => [
  { name: names[0], bytes: read(`src/export/fixtures/${dir}/old.${ext}`) },
  { name: names[1], bytes: read(`src/export/fixtures/${dir}/new.${ext}`) },
];

/** The real result, with the document views the worker builds for it. */
async function shownOf([oldFile, newFile]: [InputFile, InputFile]): Promise<Shown> {
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(oldFile, newFile, {}, { onDocuments: (a, b) => { docs = [a, b]; } });
  if (outcome.kind !== 'result') throw new Error(`refused: ${outcome.message}`);
  if (!docs) return outcome;
  const view = docs[0].format === 'docx' || docs[0].format === 'pdf' ? buildWordView(docs[0], docs[1], outcome.changes, {}) : buildDocumentView(docs[0], docs[1], outcome.changes, {});
  return { ...outcome, view };
}

/** The HTML the screen saves, read back as a document. */
async function savedHtml(): Promise<{ name: string; html: string; doc: Document }> {
  fireEvent.click(document.querySelector('.export__button')!);
  fireEvent.click(document.querySelector<HTMLButtonElement>('[data-export="html"]')!);
  await waitFor(() => expect(saved).toHaveLength(1), { timeout: 10_000 });
  const { name, text } = saved[0]!;
  return { name, html: text, doc: new DOMParser().parseFromString(text, 'text/html') };
}

const norm = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
/** The list, row by row: a card's words, or a group row's words and then each of its cards. */
function listTexts(root: ParentNode, head: string): string[] {
  const out: string[] = [];
  for (const li of Array.from(root.querySelectorAll(':scope .changes__list > li'))) {
    const group = li.querySelector(head);
    if (group) out.push(`group: ${norm(group.textContent)}`);
    for (const card of Array.from(li.querySelectorAll('[data-change]'))) out.push(norm(card.textContent));
  }
  return out;
}

describe('the HTML export\'s list is the screen\'s list (Stage 9 Part C, decision 11)', () => {
  it('text-07 with Modified off and a search on', async () => {
    render(<Result shown={await shownOf(keyPair('text-07-hundred-changes', 'txt'))} onBack={() => {}} />);
    fireEvent.click(document.querySelector('.filters__types .filter--modified')!);
    fireEvent.change(document.querySelector<HTMLInputElement>('.search input')!, { target: { value: 'tower' } });
    const screen = listTexts(document, '.change-group__head');
    expect(screen.length).toBeGreaterThan(0);
    const { name, doc } = await savedHtml();
    expect(name).toMatch(/^diffdoc-new-\d{4}-\d{2}-\d{2}\.html$/);
    expect(listTexts(doc, '.change-group__head')).toEqual(screen);
    // The "Left out" block is at the top, before the list, and names both.
    const leftOut = doc.querySelector('.left-out')!;
    expect(Array.from(leftOut.querySelectorAll('li')).map((l) => l.textContent)).toEqual([
      'Modified changes are left out by a filter.', 'Only the changes that match the search “tower” are included.',
    ]);
    expect(leftOut.compareDocumentPosition(doc.querySelector('.changes')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(doc.querySelector('.summary')!.textContent).toBe('100 changes detected · 20 added · 20 removed · 60 modified');
    expect(doc.querySelector('.showing')!.textContent).toBe(`Showing ${screen.length} of 100 changes`);
    // Every listed change is a plain link to its place in Side by Side.
    for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a.change'))) {
      expect(doc.getElementById(a.getAttribute('href')!.slice(1))).not.toBeNull();
    }
    expect(doc.querySelectorAll('a.change')).toHaveLength(screen.length);
  });

  it('docx-20: a table row\'s cells are separated, so the row never reads as one number', async () => {
    render(<Result shown={await shownOf(keyPair('docx-20-repeated-swap', 'docx'))} onBack={() => {}} />);
    const { doc } = await savedHtml();
    // The cells are in their own columns, and the separator between them is in the text too: the row
    // reads "Q4 | 1,400" and not "Q41,400" (the Text View's way).
    const rows = Array.from(doc.querySelectorAll('.trow__cells')).map((r) => norm(r.textContent));
    expect(rows).toContain('Q4 | 1,400');
    expect(rows).toContain('Q1 | 1,400');
  });

  it('docx-20 (a swap group, open as a details row), svg-08 (an element moved and changed) and md-03 (a detail line)', async () => {
    for (const [dir, ext, links] of [['docx-20-repeated-swap', 'docx', 3], ['svg-08-moved-and-changed', 'svg', 2], ['md-03-bold-added', 'md', 1]] as const) {
      render(<Result shown={await shownOf(keyPair(dir, ext))} onBack={() => {}} />);
      const screen = listTexts(document, '.change-group__head');
      const { doc } = await savedHtml();
      expect(listTexts(doc, '.change-group__head'), dir).toEqual(screen);
      expect(doc.querySelectorAll('a.change'), dir).toHaveLength(links);
      for (const a of Array.from(doc.querySelectorAll<HTMLAnchorElement>('a.change'))) expect(doc.getElementById(a.getAttribute('href')!.slice(1)), dir).not.toBeNull();
      if (dir !== 'md-03-bold-added') expect(doc.querySelector('details[open] > summary.change-group__head'), dir).not.toBeNull();
      cleanup(); saved.length = 0;
    }
  });
});

/**
 * The code family (Stage 12 Part K, round 2, the owner's answer of 2026-12-03, 12.38): a code
 * result's lines are drawn in the code (monospace) face, as the screen draws them, and every other
 * result keeps the face it has.
 *
 * The face is the system's own: no font file is in the export, and the file's own policy is exactly
 * the one it was.
 */
describe('the code face in the HTML export (12.38)', () => {
  it('a code result is drawn in the code face, and the file carries the rule for it', async () => {
    render(<Result shown={await shownOf(keyPair('code-01-js-word-changed', 'js'))} onBack={() => {}} />);
    const { html, doc } = await savedHtml();
    // The view of the code carries the class, and the file carries the rule for it.
    expect(doc.querySelector('.sbs')?.className).toBe('sbs sbs--code');
    expect(html).toContain('.sbs--code .para__text,.sbs--code .para__line{font-family:ui-monospace');
    // The face is the system's own: no font file is in the file.
    expect(html).not.toContain('@font-face');
    expect(html).not.toContain('.ttf');
    // The file's own policy is exactly the one it was.
    expect(Array.from(doc.querySelectorAll('meta[http-equiv]')).map((m) => m.getAttribute('content'))).toEqual([HTML_POLICY]);
    // The code's words and its line numbers are in the file.
    expect(doc.body.textContent).toContain('export const greeting');
    expect(doc.querySelectorAll('.sbs .para__line').length).toBeGreaterThan(0);
  });

  it('a plain text result keeps the face it has', async () => {
    render(<Result shown={await shownOf(keyPair('text-01-words-edited', 'txt'))} onBack={() => {}} />);
    const { html, doc } = await savedHtml();
    expect(doc.querySelector('.sbs')?.className).toBe('sbs');
    expect(html).not.toContain('sbs--code');
  });

  it('a Markdown result keeps the face it has', async () => {
    render(<Result shown={await shownOf(keyPair('md-03-bold-added', 'md'))} onBack={() => {}} />);
    const { html, doc } = await savedHtml();
    expect(doc.querySelector('.sbs')?.className).toBe('sbs');
    expect(html).not.toContain('sbs--code');
  });
});

/** Everything the safety rule says the file must never hold (decision 5). */
function safetyChecks(html: string, doc: Document) {
  const metas = Array.from(doc.querySelectorAll('meta[http-equiv]'));
  expect(metas.map((m) => [m.getAttribute('http-equiv'), m.getAttribute('content')])).toEqual([['Content-Security-Policy', HTML_POLICY]]);
  // The policy comes before anything that could load: right after the charset.
  expect(doc.head.firstElementChild!.getAttribute('charset')).toBe('utf-8');
  expect(doc.head.children[1]).toBe(metas[0]);
  expect(doc.querySelectorAll('script, iframe, frame, object, embed, link, base, form, audio, video, source, track, svg, math, template')).toHaveLength(0);
  expect(/<script/i.test(html)).toBe(false);
  for (const el of Array.from(doc.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      expect(attr.name.startsWith('on'), `${el.tagName} ${attr.name}`).toBe(false);
      expect(['srcset', 'action', 'formaction', 'xlink:href', 'background', 'poster', 'ping'].includes(attr.name)).toBe(false);
      if (attr.name === 'href') expect(attr.value.startsWith('#'), attr.value).toBe(true);
      if (attr.name === 'src') expect(attr.value).toMatch(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/);
      if (attr.name === 'style') expect(/url\(|expression|@import|javascript:/i.test(attr.value), attr.value).toBe(false);
    }
  }
}

describe('the HTML safety test (Stage 9 Part C, decision 11 (b))', () => {
  it('a TXT pair holding a script, an onerror attribute and a javascript: link shows them as plain text', async () => {
    render(<Result shown={await shownOf(fixture('markup-txt', 'txt'))} onBack={() => {}} />);
    const { html, doc } = await savedHtml();
    safetyChecks(html, doc);
    const text = doc.body.textContent!;
    for (const s of ['<script>alert(1)</script>', '<img src=x onerror="alert(1)">', '<a href="javascript:alert(1)">click me</a>', '[click](javascript:alert(1))', '</textarea><svg onload=alert(1)>']) {
      expect(text, s).toContain(s);
    }
  });

  it('an MD pair holding the same shows them as plain text', async () => {
    render(<Result shown={await shownOf(fixture('markup-md', 'md'))} onBack={() => {}} />);
    const { html, doc } = await savedHtml();
    safetyChecks(html, doc);
    const text = doc.body.textContent!;
    for (const s of ['<script>alert(2)</script>', 'onerror="alert(1)"', 'javascript:alert(1)']) expect(text, s).toContain(s);
  });

  it('an SVG with a script inside and one real change: the cleaned source, the script gone, the text as text', async () => {
    const shown = await shownOf(fixture('script-svg', 'svg'));
    expect(shown.changes.map((c) => c.label)).toContain('Element changed');
    render(<Result shown={shown} onBack={() => {}} />);
    const { html, doc } = await savedHtml();
    safetyChecks(html, doc);
    const text = doc.body.textContent!;
    // The text element's own words are words: shown as text.
    expect(text).toContain('<script>alert(1)</script>');
    // What the cleaner removed is not in the file at all (SVG-1): the onload, the onclick, the link.
    for (const s of ['onload', 'onclick', 'javascript:']) expect(html, s).not.toContain(s);
    expect(doc.querySelectorAll('a.change')).toHaveLength(shown.changes.length);
  });

  it('a file name made of markup is plain text everywhere it is written', async () => {
    const name = '<img src=x onerror=alert(3)>.txt';
    render(<Result shown={await shownOf(fixture('markup-txt', 'txt', ['old.txt', name]))} onBack={() => {}} />);
    const { name: saved, html, doc } = await savedHtml();
    safetyChecks(html, doc);
    expect(doc.title).toBe(`DiffDoc: ${name}`);
    expect(doc.querySelector('h1')!.textContent).toBe(name);
    expect(saved).toMatch(/^diffdoc--img src=x onerror=alert\(3\)--\d{4}-\d{2}-\d{2}\.html$/);
  });

  it('the answer key\'s unsafe-04-svg-with-script, read only: no script, no event attribute, in the export', async () => {
    const shown = await shownOf(keyPair('unsafe-04-svg-with-script', 'svg'));
    render(<Result shown={shown} onBack={() => {}} />);
    const { html, doc } = await savedHtml();
    safetyChecks(html, doc);
    expect(html).not.toContain('alert');
    expect(html).not.toContain('onload');
  });
});
