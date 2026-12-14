// The windowed list (Stage 12 Part J, round 3, the owner's answer 12.30).
//
// The document views draw every row of the file. A file with many lines makes a very big page:
// 34,500 lines are 69,000 rows in Side by Side and 454,940 DOM nodes, and the browser needs
// 1.8 GB for them; 20,003 lines are 260,266 DOM nodes and 1.2 GB.
//
// **The window is for big results only.** A result of at most `LIMITS.windowRows` rows is drawn
// whole, exactly as today: the browser's own Ctrl+F finds a line in it, and the site's own tests
// are untouched. Above that size the document views draw only the rows near the screen: the rows
// in view plus a margin, and two spacer rows keep the height of the document, so the scrollbar
// keeps its size.
//
// Some rows are drawn whatever the screen shows: the row of the current change (so the jump to a
// change still works) and the rows that hold the search text (so the search's places are still on
// the screen and Enter can step through them).
//
// The rows to draw are worked out while the view is drawn, not in an effect: the row of the
// current change must be on the screen in the same turn as the change, or the jump to it finds
// nothing.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { LIMITS } from '@diffdoc/engine';

/** How many rows are drawn above and below the screen. */
const MARGIN = 120;

/** The height of one row, in pixels: the guess at first, the measured height after the first draw. */
const GUESS = 26;

export interface Range {
  readonly start: number;
  readonly end: number;
}

/**
 * The rows to draw: the ones near the screen, plus the ones that must be there.
 *
 * `pinned` are the row numbers that are always drawn (the current change's row, the rows that
 * hold the search text). `rowSelector` says what a drawn row looks like, so its height can be
 * measured.
 */
function useRowWindow(count: number, pinned: readonly number[], rowSelector: string): {
  range: Range;
  host: RefObject<HTMLDivElement | null>;
  rowHeight: number;
} {
  const host = useRef<HTMLDivElement | null>(null);
  const [scroll, setScroll] = useState(0);
  const [measured, setMeasured] = useState({ top: 0, height: GUESS });
  const pinnedKey = pinned.join(',');

  const range = useMemo<Range>(() => {
    const h = measured.height > 0 ? measured.height : GUESS;
    const first = Math.floor((scroll - measured.top) / h) - MARGIN;
    const last = Math.ceil((scroll + window.innerHeight - measured.top) / h) + MARGIN;
    let start = Math.max(0, Math.min(first, count));
    let end = Math.max(0, Math.min(last, count));
    for (const p of pinned) {
      start = Math.min(start, Math.max(0, p - MARGIN));
      end = Math.max(end, Math.min(count, p + MARGIN + 1));
    }
    if (end < start) end = start;
    return { start, end };
  }, [count, pinnedKey, scroll, measured]);

  const onScroll = useCallback(() => { setScroll(window.scrollY); }, []);
  useEffect(() => {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [onScroll]);

  // Where the drawn rows start in the document, and how tall a row is: both are measured from
  // the rows that are on the screen. The height of a row is measured ONCE and then kept: if it
  // changed with every window, the height of the document would change with it, the browser would
  // move the scroll, and the page would never settle.
  useLayoutEffect(() => {
    // The two spacers get the height of THIS window first, before anything below reads the layout
    // (Stage 13 Part I2, the owner's answer 13.35). React has already put the new window's rows in
    // the page; with the spacers still at the old window's height, the measurement below would make
    // the browser lay out a page that is briefly much shorter (21,000 px shorter in the measured
    // case), and WebKit then moves the scroll back to the greatest scroll of that short page, so a
    // jump to a change far down ended with the change off the screen. The height of the spacers is
    // set through CSS variables on the document's root, so that no element of the view carries a
    // style attribute (the rule the code view check proves).
    const root = document.documentElement;
    root.style.setProperty('--dd-window-top', `${range.start * measured.height}px`);
    root.style.setProperty('--dd-window-bottom', `${Math.max(0, (count - range.end) * measured.height)}px`);
    const box = host.current;
    if (!box) return;
    const rows = box.querySelectorAll(rowSelector);
    let height = measured.height;
    if (rows.length && height === GUESS) {
      let total = 0;
      for (const row of rows) total += (row as HTMLElement).offsetHeight;
      const h = total / rows.length;
      if (h > 0) height = h;
    }
    const top = box.getBoundingClientRect().top + window.scrollY;
    setMeasured((old) => (old.top === top && old.height === height ? old : { top, height }));
  });

  return { range, host, rowHeight: measured.height };
}

/**
 * The rows of a view, windowed: only the rows near the screen are drawn, and two spacers keep
 * the height of the document.
 */
function Windowed({ count, pinned, rowSelector, children }: {
  count: number;
  pinned: readonly number[];
  rowSelector: string;
  children: (start: number, end: number) => ReactNode;
}) {
  // The height of the two spacers is set inside the window's own layout effect (useRowWindow),
  // before the layout is read.
  const { range, host } = useRowWindow(count, pinned, rowSelector);
  return (
    <div ref={host}>
      <div className="window__space window__space--top" aria-hidden="true" />
      {children(range.start, range.end)}
      <div className="window__space window__space--bottom" aria-hidden="true" />
    </div>
  );
}

/**
 * The rows of a view: a result of at most `LIMITS.windowRows` rows is drawn whole, exactly as
 * today; a bigger one is drawn as a window.
 */
export function WindowedRows({ count, pinned, rowSelector, children }: {
  count: number;
  pinned: readonly number[];
  rowSelector: string;
  children: (start: number, end: number) => ReactNode;
}) {
  if (count <= LIMITS.windowRows) return <>{children(0, count)}</>;
  return <Windowed count={count} pinned={pinned} rowSelector={rowSelector}>{children}</Windowed>;
}

/** The rows that hold the search text: they are drawn whatever the screen shows. */
export function rowsWithText(texts: readonly (string | undefined)[], query: string): number[] {
  if (!query) return [];
  const needle = query.toLowerCase();
  const out: number[] = [];
  texts.forEach((text, at) => {
    if (text && text.toLowerCase().includes(needle)) out.push(at);
  });
  return out;
}
