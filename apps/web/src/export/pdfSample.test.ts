// @vitest-environment node
//
// The sample report of Stage 9 Part E1: the words of a table row, the way the screen writes them
// ("Q4 | 1,400", the one place that joins the cells: cardText.ts), and the two sides of a change.
import { describe, expect, it } from 'vitest';
import { tableRowWords } from '../cardText.ts';
import { wordsForSide } from './pdfSample.ts';

/** The cells of docx-20's changed row, as the view holds them: the old and the new cell. */
const cells = [
  { text: 'Q4', words: [{ op: 'removed' as const, text: 'Q4' }, { op: 'added' as const, text: 'Q1' }] },
  { text: '1,400' },
];

describe('the sample report', () => {
  it('writes a table row as "Q4 | 1,400", the Text View\'s way', () => {
    const words = tableRowWords(cells);
    expect(words.map((word) => word.text).join('')).toBe('Q4Q1 | 1,400');
  });

  it('keeps the old words on the old side and the new words on the new side', () => {
    const words = tableRowWords(cells);
    expect(wordsForSide(words, 'old').map((word) => word.text).join('')).toBe('Q4 | 1,400');
    expect(wordsForSide(words, 'new').map((word) => word.text).join('')).toBe('Q1 | 1,400');
  });
});
