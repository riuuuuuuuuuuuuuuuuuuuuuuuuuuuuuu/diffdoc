// @vitest-environment node
//
// The PDF report's font (Stage 9 Part E1, plan decision 7 and the owner's answer of 2026-11-16):
// Noto Sans Regular, one TTF file, fetched by scripts/fetch-pdf-font.mjs. The maker writes the
// text the font holds as real text, and draws the rest as a picture, so the tests say what the
// font holds.
//
// The font is not in the repository: the tests that need it are skipped when it has not been
// fetched (run "node scripts/fetch-pdf-font.mjs" first).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { canDrawAsText, fontCmap, textRuns } from './pdfFont.ts';

const FONT = new URL('../../../../answer-key/.cache/pdf-font/NotoSans-Regular.ttf', import.meta.url);
const fetched = existsSync(FONT);
const cmap = fetched ? fontCmap(new Uint8Array(readFileSync(FONT))) : new Set<number>();

describe("the PDF report's font", () => {
  it.skipIf(!fetched)('holds Latin, Greek and Cyrillic', () => {
    for (const character of ['A', 'z', '0', '·', '—', '€']) {
      expect(canDrawAsText(character.codePointAt(0)!, cmap)).toBe(true);
    }
    for (const character of ['Ω', 'γ', 'Ж', 'щ', 'ё']) {
      expect(canDrawAsText(character.codePointAt(0)!, cmap)).toBe(true);
    }
  });

  it.skipIf(!fetched)('does not hold the scripts that are drawn as pictures', () => {
    for (const character of ['中', 'あ', 'ا', 'क', '😀']) {
      expect(canDrawAsText(character.codePointAt(0)!, cmap)).toBe(false);
    }
  });

  it.skipIf(!fetched)('does not hold the arrows, so the Text View\'s "→" and "↵" are pictures', () => {
    // The font has no arrows. The spacing signs of the Text View are therefore pictures in the
    // PDF, like the text of a script it does not hold.
    for (const character of ['→', '↵']) {
      expect(canDrawAsText(character.codePointAt(0)!, cmap)).toBe(false);
    }
  });

  it.skipIf(!fetched)('splits a line into the text it holds and the text it does not', () => {
    const runs = textRuns('Latin Ω and 中文', cmap);
    expect(runs.map((run) => [run.text, run.picture])).toEqual([
      ['Latin Ω and ', false],
      ['中文', true],
    ]);
  });

  it.skipIf(!fetched)('keeps the words of a script it does not hold in one picture', () => {
    // The space between two Arabic words is drawn with them, so the words keep their distance.
    const runs = textRuns('Arabic: الثعلب البني', cmap);
    expect(runs.map((run) => [run.text, run.picture])).toEqual([
      ['Arabic: ', false],
      ['الثعلب البني', true],
    ]);
  });

  it.skipIf(!fetched)('keeps the full stop of a right-to-left sentence with the sentence', () => {
    // The full stop is drawn with the Arabic words, so it stands at the end of the sentence and not
    // at the end of the line (the owner's fix of 2026-11-16).
    const runs = textRuns('Arabic: الكسول.', cmap);
    expect(runs.map((run) => [run.text, run.picture])).toEqual([
      ['Arabic: ', false],
      ['الكسول.', true],
    ]);
    // A Latin sentence keeps its full stop as real text.
    expect(textRuns('The dog.', cmap).map((run) => [run.text, run.picture])).toEqual([['The dog.', false]]);
  });

  it.skipIf(!fetched)('writes the sign of a change as real text', () => {
    // The change's symbol ("~", "+", "−") is a sign and not a letter: it is real text, so the line
    // reads as the screen writes it.
    expect(textRuns('~  Text changed', cmap).map((run) => [run.text, run.picture])).toEqual([['~  Text changed', false]]);
  });

  it.skipIf(!fetched)('draws the arrow as a picture of its own, so it is visible', () => {
    // The font has no glyph for the arrow: it cannot join a text run (the run would come out with a
    // hole in it), so it is drawn as a picture, the way the E1 sample drew it (the owner's fix of
    // 2026-11-16, the second round).
    const runs = textRuns('Line 265 → Line 23', cmap);
    expect(runs.map((run) => [run.text, run.picture])).toEqual([
      ['Line 265 ', false],
      ['→ ', true],
      ['Line 23', false],
    ]);
  });

  it('keeps every character of the line, whichever run it is in', () => {
    const text = 'Latin Ω and 中文';
    expect(textRuns(text, cmap).map((run) => run.text).join('')).toBe(text);
  });
});
