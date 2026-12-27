// The words of a Formatting changed card (Stage 14 Part C, the owner's answer of 2026-12-16,
// 14.40): the six names of a document's run keep the words they always had, and a cell's two more
// properties are written "Number format" and "Fill colour".
import { describe, expect, it } from 'vitest';
import type { ChangeCard, FormattingProperty } from '@diffdoc/engine';
import { detailLine, explain } from './cardText.ts';

const card = (property: FormattingProperty, text = 'deadline'): ChangeCard => ({
  type: 'Modified', label: 'Formatting changed', contentType: 'Formatting', significance: 'Minor',
  location: { kind: 'line', line: 3 }, detail: { property, text },
});

describe('the words of a Formatting changed card', () => {
  it('writes the six names of a document as it always did', () => {
    expect(explain(card('bold'))).toBe('Bold changed: “deadline”');
    expect(explain(card('italic'))).toBe('Italic changed: “deadline”');
    expect(explain(card('underline'))).toBe('Underline changed: “deadline”');
    expect(explain(card('font'))).toBe('Font changed: “deadline”');
    expect(explain(card('size'))).toBe('Size changed: “deadline”');
    expect(explain(card('colour'))).toBe('Colour changed: “deadline”');
  });

  it('writes the two names of 14.40 in full', () => {
    expect(explain(card('number format', '1,400'))).toBe('Number format changed: “1,400”');
    expect(explain(card('fill colour', '1,400'))).toBe('Fill colour changed: “1,400”');
  });

  it('writes the two names of 14.83 in full', () => {
    expect(explain(card('border', '1,400'))).toBe('Border changed: “1,400”');
    expect(explain(card('alignment', '1,400'))).toBe('Alignment changed: “1,400”');
  });

  it('is the detail line of the card, on screen and in every export', () => {
    expect(detailLine(card('number format', '1,400'))).toBe('Number format changed: “1,400”');
    expect(detailLine(card('fill colour', '1,400'))).toBe('Fill colour changed: “1,400”');
    expect(detailLine(card('bold'))).toBe('Bold changed: “deadline”');
  });
});
