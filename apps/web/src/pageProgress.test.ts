import { describe, expect, it } from 'vitest';
import { PAGE_SHARE, pagesFraction, type PagesSeen } from './pageProgress.ts';

/** The bar after each message, as Home.tsx keeps it. */
function bar(messages: [file: 'old' | 'new', page: number, pages: number][]): number[] {
  const seen: PagesSeen = {};
  let fraction = 0;
  return messages.map(([file, page, pages]) => {
    seen[file] = { page, pages };
    fraction = pagesFraction(seen, fraction);
    return fraction;
  });
}

describe('pagesFraction', () => {
  it('never goes back when the second file\'s page count comes after the first file is read', () => {
    // A 2-page old file read before the 300-page new file sends anything: before, 80% then 0.8%.
    const fractions = bar([['old', 1, 2], ['old', 2, 2], ['new', 1, 300], ['new', 150, 300], ['new', 300, 300]]);
    for (let k = 1; k < fractions.length; k++) expect(fractions[k]).toBeGreaterThanOrEqual(fractions[k - 1]!);
    expect(fractions[1]).toBe(0);
    expect(fractions[2]).toBeCloseTo(PAGE_SHARE * (3 / 302));
    expect(fractions.at(-1)).toBe(PAGE_SHARE);
  });

  it('counts pages of both files once both are known', () => {
    expect(bar([['old', 1, 10], ['new', 5, 10]]).at(-1)).toBeCloseTo(PAGE_SHARE * (6 / 20));
  });

  it('stays at PAGE_SHARE at most, and at its previous value for an empty pair', () => {
    expect(pagesFraction({ old: { page: 0, pages: 0 }, new: { page: 0, pages: 0 } }, 0.3)).toBe(0.3);
    expect(pagesFraction({ old: { page: 9, pages: 3 }, new: { page: 9, pages: 3 } }, 0)).toBe(PAGE_SHARE);
  });
});
