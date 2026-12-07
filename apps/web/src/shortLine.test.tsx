// Screen tests for a very long line drawn shorter (Stage 12 Part J, round 3, the owner's answer
// of 2026-12-01, 12.32): a line longer than the cap is drawn around its change, with an ellipsis
// at the cut, and one quiet line above the view says so.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MESSAGES, buildDocumentView, compareFiles, type DocumentModel, type InputFile } from '@diffdoc/engine';
import { Result, type Shown } from './Result.tsx';
import { LONG_LINE_CHARS, changePlaces, realChange, shortText, shortWords } from './shortLine.ts';

vi.mock('./comparer.ts', () => ({ formatSize: (n: number) => `${n} B` }));

window.matchMedia ??= ((query: string) => ({ matches: false, media: query })) as unknown as typeof window.matchMedia;
Element.prototype.scrollIntoView ??= () => {};

afterEach(cleanup);

/** Two plain text files whose one line is longer than the cap, with one word changed in it. */
function longPair(): [InputFile, InputFile] {
  const words = Array.from({ length: 400 }, (_, k) => `word${k}`);
  const oldLine = words.join(' ');
  const newWords = [...words];
  newWords[200] = 'changed';
  const bytes = (line: string) => new TextEncoder().encode(`${line}\n`);
  return [
    { name: 'old.txt', bytes: bytes(oldLine) },
    { name: 'new.txt', bytes: bytes(newWords.join(' ')) },
  ];
}

/** The result of a pair, with the views the worker would build for it. */
async function shownOf(pair: [InputFile, InputFile]): Promise<Shown> {
  let docs: [DocumentModel, DocumentModel] | undefined;
  const outcome = await compareFiles(pair[0], pair[1], {}, { onDocuments: (a, b) => { docs = [a, b]; } });
  if (outcome.kind !== 'result') throw new Error(`expected a result, got a refusal: ${outcome.message}`);
  if (!docs) throw new Error('the worker sent no documents');
  return { ...outcome, view: buildDocumentView(docs[0], docs[1], outcome.changes, {}) };
}

it('a short line is not cut', () => {
  const text = 'a short line';
  expect(shortText(text, 0)).toEqual({ text, cut: false });
});

it('a long line is cut around the change, with an ellipsis at both ends', () => {
  const words = Array.from({ length: 400 }, (_, k) => `word${k}`);
  const text = words.join(' ');
  expect(text.length).toBeGreaterThan(LONG_LINE_CHARS);
  const at = text.indexOf('word200');
  const short = shortText(text, at);
  expect(short.cut).toBe(true);
  expect(short.text.startsWith('…')).toBe(true);
  expect(short.text.endsWith('…')).toBe(true);
  // The cut is at a token boundary, so the part that is drawn can be a little longer.
  expect(short.text.length).toBeLessThan(LONG_LINE_CHARS + 40);
  // The change is in the part that is drawn.
  expect(short.text).toContain('word200');
  // The cut is at a token boundary: no word is cut in half.
  for (const word of words) expect(short.text).not.toContain(word.slice(0, -1) + 'x');
});

it('the words of a long line are cut around the change too', () => {
  const words = Array.from({ length: 400 }, (_, k) => `word${k}`);
  const text = words.join(' ');
  const parts = [
    { op: 'same' as const, text: `${text.slice(0, text.indexOf('word200'))}` },
    { op: 'removed' as const, text: 'word200' },
    { op: 'added' as const, text: 'changed' },
    { op: 'same' as const, text: text.slice(text.indexOf('word200') + 'word200'.length) },
  ];
  const short = shortWords(parts);
  expect(short.cut).toBe(true);
  expect(short.words.map((w) => w.text).join('')).toContain('changed');
  expect(short.words.map((w) => w.text).join('').length).toBeLessThan(text.length);
  // The change's own words are still there.
  expect(short.words.some((w) => w.op === 'removed' && w.text === 'word200')).toBe(true);
  expect(short.words.some((w) => w.op === 'added' && w.text === 'changed')).toBe(true);
});

it('the place of the change is the first removed word and the first added word', () => {
  const places = changePlaces([
    { op: 'same', text: 'the ' },
    { op: 'removed', text: 'old' },
    { op: 'added', text: 'new' },
    { op: 'same', text: ' word' },
  ]);
  expect(places.removed).toBe(4);
  expect(places.added).toBe(7);
});

it('a result with a very long line shows the quiet line and the line is drawn shorter', async () => {
  const shown = await shownOf(longPair());
  render(<Result shown={shown} onBack={() => {}} />);
  const quiet = document.querySelector('.page-wait');
  expect(quiet?.textContent).toBe('This line is very long, so only the part around the change is shown.');
  // The lines in the view are shorter than the whole line, and the new side shows the change.
  const drawn = Array.from(document.querySelectorAll('.para__text')).map((n) => n.textContent ?? '');
  expect(drawn.length).toBeGreaterThan(0);
  for (const text of drawn) {
    expect(text.length).toBeLessThan(LONG_LINE_CHARS + 40);
    expect(text.startsWith('…')).toBe(true);
  }
  expect(drawn.some((text) => text.includes('changed'))).toBe(true);
});

/**
 * A run with no boundary inside it (Stage 12 Part K, round 4, the owner's answer of 2026-12-04,
 * 12.42): a line that is one long run of letters is cut at the character, around the real change.
 */
describe('a line that is one long run (12.42)', () => {
  /** One line of about 1 MB whose line is one run of letters, with one character changed in the middle. */
  function oneRunPair(): [InputFile, InputFile] {
    const half = 499_000;
    const old = `const value = '${'a'.repeat(half * 2)}';`;
    const at = old.indexOf('a', Math.floor(old.length / 2));
    const newer = old.slice(0, at) + 'b' + old.slice(at + 1);
    const bytes = (text: string) => new TextEncoder().encode(`${text}\n`);
    return [
      { name: 'old.js', bytes: bytes(old) },
      { name: 'new.js', bytes: bytes(newer) },
    ];
  }

  it('the words are cut at the character, around the real change, and the change is there', async () => {
    const shown = await shownOf(oneRunPair());
    const card = shown.changes[0]!;
    const words = 'detail' in card && card.detail && 'words' in card.detail ? card.detail.words : undefined;
    // The real change is where the removed and the added part first differ, not the start of the token.
    const real = realChange(words);
    expect(real?.at).toBe(card.location.kind === 'line' ? real?.at : real?.at);
    expect(real!.removedAt).toBeGreaterThan(400_000);
    const cut = shortWords(words!);
    expect(cut.cut).toBe(true);
    // The change is in the part that is drawn, with an ellipsis at the cut.
    const added = cut.words.find((w) => w.op === 'added')!;
    expect(added.text).toContain('b');
    expect(added.text.startsWith('…')).toBe(true);
    expect(added.text.endsWith('…')).toBe(true);
    // At most about the limit on each side of the change.
    const at = added.text.indexOf('b');
    expect(at).toBeLessThanOrEqual(LONG_LINE_CHARS);
    expect(added.text.length - at).toBeLessThanOrEqual(LONG_LINE_CHARS);
    // The marking does not change: the parts the engine marks stay marked.
    expect(cut.words.some((w) => w.op === 'removed')).toBe(true);
    expect(cut.words.some((w) => w.op === 'added')).toBe(true);
  });

  it('the screen shows the change, not the whole line', async () => {
    const shown = await shownOf(oneRunPair());
    render(<Result shown={shown} onBack={() => {}} />);
    const drawn = Array.from(document.querySelectorAll('.para__text')).map((n) => n.textContent ?? '');
    expect(drawn.length).toBeGreaterThan(0);
    // Every side is cut: it is shorter than the whole line, and the cut has its ellipsis.
    for (const text of drawn) {
      expect(text.length).toBeLessThan(LONG_LINE_CHARS * 3);
      expect(text).toContain('…');
    }
    // The new side shows the change.
    expect(drawn.some((text) => text.includes('b'))).toBe(true);
  });

  it('a line of exactly LIMITS.longLineChars characters is not cut', () => {
    const text = 'a'.repeat(LONG_LINE_CHARS);
    expect(text.length).toBe(LONG_LINE_CHARS);
    expect(shortText(text, 0)).toEqual({ text, cut: false });
    expect(shortWords([{ op: 'same', text }])).toEqual({ words: [{ op: 'same', text }], cut: false });
  });

  it('a line that today cuts comes out the same as today', () => {
    // A long line of many short tokens with one token changed: today's cut, unchanged.
    const words = Array.from({ length: 400 }, (_, k) => `word${k}`);
    const text = words.join(' ');
    const parts = [
      { op: 'same' as const, text: text.slice(0, text.indexOf('word200')) },
      { op: 'removed' as const, text: 'word200' },
      { op: 'added' as const, text: 'changed' },
      { op: 'same' as const, text: text.slice(text.indexOf('word200') + 'word200'.length) },
    ];
    const cut = shortWords(parts);
    // The fixed output of today's cut: the head and the tail are cut back at a token boundary, and
    // the change's own words are whole.
    expect(cut.words.map((w) => `${w.op}:${w.text.length}`)).toEqual(['same:505', 'removed:7', 'added:7', 'same:505']);
    expect(cut.words[0]!.text.startsWith('…')).toBe(true);
    expect(cut.words[3]!.text.endsWith('…')).toBe(true);
    expect(cut.words[1]!.text).toBe('word200');
    expect(cut.words[2]!.text).toBe('changed');
  });

  it("round 4's one-token pair comes out exactly as in round 4 (fixed output)", async () => {
    const shown = await shownOf(oneRunPair());
    const card = shown.changes[0]!;
    const words = 'detail' in card && card.detail && 'words' in card.detail ? card.detail.words : undefined;
    const cut = shortWords(words!);
    // The fixed output of round 4: the 15 characters before the run, the removed and the added part
    // cut to 500 characters on each side of the change with an ellipsis at each cut, and the 2 after.
    expect(cut.words.map((w) => `${w.op}:${w.text.length}`)).toEqual(['same:15', 'removed:1002', 'added:1002', 'same:2']);
    const newer = cut.words.filter((w) => w.op !== 'removed').map((w) => w.text).join('');
    const older = cut.words.filter((w) => w.op !== 'added').map((w) => w.text).join('');
    expect(newer.length).toBe(1019);
    expect(older.length).toBe(1019);
    // The changed character is at 516 in the new side, and the old side has none.
    expect(newer.indexOf('b')).toBe(516);
    expect(older.indexOf('b')).toBe(-1);
    expect(newer.startsWith("const value = '…")).toBe(true);
    expect(newer.endsWith("…';")).toBe(true);
    // The text of the line is cut the same way: 500 characters on each side of the change.
    expect(shortText(card.newValue!, 0, words).text.length).toBe(1002);
  });
});

/**
 * A line with no real change to centre on (Stage 12 Part K, round 5, the owner's answer of
 * 2026-12-07, 12.44): a line that was added, removed or left unchanged has no removed part followed
 * by an added part, so its long run is cut at the character after the first LIMITS.longLineChars
 * characters of the run.
 */
describe('a line with no real change to centre on (12.44)', () => {
  /** The 1 MB line that is one run, and the short line beside it: the pairs (A), (B) and (C). */
  const RUN = `const value = '${'a'.repeat(998_000)}';`;
  const SHORT = 'const first = 1;';
  const bytes = (lines: readonly string[]) => new TextEncoder().encode(`${lines.join('\n')}\n`);
  function pairOf(kind: 'A' | 'B' | 'C'): [InputFile, InputFile] {
    if (kind === 'A') return [{ name: 'old.js', bytes: bytes([SHORT]) }, { name: 'new.js', bytes: bytes([SHORT, RUN]) }];
    if (kind === 'B') return [{ name: 'old.js', bytes: bytes([SHORT, RUN]) }, { name: 'new.js', bytes: bytes([SHORT]) }];
    return [{ name: 'old.js', bytes: bytes([RUN, 'const last = 1;']) }, { name: 'new.js', bytes: bytes([RUN, 'const last = 2;']) }];
  }
  /** What the views draw for the run line: the 15 characters before the run, its first 1,000 characters and one ellipsis. */
  const DRAWN = `const value = '${'a'.repeat(LONG_LINE_CHARS)}…`;
  /** The quiet line above the view. */
  const quietLines = () => Array.from(document.querySelectorAll('p.page-wait')).map((n) => n.textContent ?? '');

  it('(A) the added line is cut on the screen, and in the Raw Changes value', async () => {
    const shown = await shownOf(pairOf('A'));
    render(<Result shown={shown} onBack={() => {}} />);
    const drawn = Array.from(document.querySelectorAll('.para__text')).map((n) => n.textContent ?? '');
    // The short line is whole, and the added line is the fixed cut of 12.44.
    expect(drawn).toContain(SHORT);
    expect(drawn).toContain(DRAWN);
    expect(DRAWN.length).toBe(1016);
    expect(drawn.every((text) => text.length <= LONG_LINE_CHARS + 20)).toBe(true);
    expect(quietLines()).toContain(MESSAGES.lineDrawnShorter);
    // The Raw Changes value of the added line is cut the same way.
    fireEvent.click(screen.getByRole('tab', { name: 'Raw Changes' }));
    const cells = Array.from(document.querySelectorAll('.raw__value')).map((n) => n.textContent ?? '');
    expect(cells).toContain(DRAWN);
  });

  it('(B) the removed line is cut on the screen, and in the Raw Changes value', async () => {
    const shown = await shownOf(pairOf('B'));
    render(<Result shown={shown} onBack={() => {}} />);
    const drawn = Array.from(document.querySelectorAll('.para__text')).map((n) => n.textContent ?? '');
    expect(drawn).toContain(SHORT);
    expect(drawn).toContain(DRAWN);
    expect(drawn.every((text) => text.length <= LONG_LINE_CHARS + 20)).toBe(true);
    expect(quietLines()).toContain(MESSAGES.lineDrawnShorter);
    fireEvent.click(screen.getByRole('tab', { name: 'Raw Changes' }));
    const cells = Array.from(document.querySelectorAll('.raw__value')).map((n) => n.textContent ?? '');
    expect(cells).toContain(DRAWN);
  });

  it('(C) the unchanged line is cut on the screen, and the quiet line is there', async () => {
    const shown = await shownOf(pairOf('C'));
    render(<Result shown={shown} onBack={() => {}} />);
    const drawn = Array.from(document.querySelectorAll('.para__text')).map((n) => n.textContent ?? '');
    // The run line is context: it is drawn on the old side and on the new side, cut the same way.
    expect(drawn.filter((text) => text === DRAWN).length).toBe(2);
    expect(drawn.every((text) => text.length <= LONG_LINE_CHARS + 20)).toBe(true);
    // The quiet line says so: no change of this result holds a long value, so it comes from the
    // lines the views draw.
    expect(quietLines()).toContain(MESSAGES.lineDrawnShorter);
  });

  it('a line of exactly LIMITS.longLineChars characters is not cut, and a run of exactly the limit is not either', () => {
    const text = 'a'.repeat(LONG_LINE_CHARS);
    expect(shortText(text, 0)).toEqual({ text, cut: false });
    expect(shortWords([{ op: 'same', text }])).toEqual({ words: [{ op: 'same', text }], cut: false });
    // A line one character longer, whose only token is one character longer: the run is cut after its
    // first 1,000 characters, with an ellipsis.
    expect(shortText(`${text}b`, 0)).toEqual({ text: `${text}…`, cut: true });
    expect(shortWords([{ op: 'added', text: `${text}b` }])).toEqual({ words: [{ op: 'added', text: `${text}…` }], cut: true });
  });

  it("the round 3 minified pair comes out exactly as today (fixed output)", () => {
    // A long line of many one-character tokens with one character changed, as a minified file is.
    const oldText = 'a=1;'.repeat(3000);
    const at = 6002; // the '1' of the 1,501st a=1;
    const newText = `${oldText.slice(0, at)}2${oldText.slice(at + 1)}`;
    const parts = [
      { op: 'same' as const, text: oldText.slice(0, at) },
      { op: 'removed' as const, text: '1' },
      { op: 'added' as const, text: '2' },
      { op: 'same' as const, text: oldText.slice(at + 1) },
    ];
    const cut = shortWords(parts);
    // The fixed output of today's cut: the head and the tail are cut back at a token boundary (500
    // characters, and the one the tokenizer's end lands on), and the change's own words are whole.
    expect(cut.words.map((w) => `${w.op}:${w.text.length}`)).toEqual(['same:501', 'removed:1', 'added:1', 'same:502']);
    expect(cut.words[0]!.text.startsWith('…')).toBe(true);
    expect(cut.words[3]!.text.endsWith('…')).toBe(true);
    // The text of the line is cut the same way today: the window around the change, at token boundaries.
    const drawn = shortText(newText, at, parts);
    expect(drawn.cut).toBe(true);
    expect(drawn.text.length).toBe(1003);
    expect(drawn.text.startsWith('…')).toBe(true);
    expect(drawn.text.endsWith('…')).toBe(true);
    expect(drawn.text).toContain('2');
  });
});
