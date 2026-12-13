// Home's choice of path for a PDF pair (Stage 6 Part C2 round 3): the Files go to the page workers, except when
// the two files are byte-identical, where nothing needs reading page by page. The worker client is mocked.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { LIMITS, MESSAGES, checkFiles, compareFiles, formatSize } from '@diffdoc/engine';
// The catalogue of the Text & Code family (Stage 12 Part G): the list on the screen is this table.
import { CODE_FORMATS, CODE_GROUPS } from '../../../packages/engine/src/intake/codeFormats.ts';

/** The id of the Programming group, looked up by its name in the catalogue (not by a number). */
const PROGRAMMING = CODE_GROUPS.find((group) => group.name === 'Programming')!.id;
import { App } from './App.tsx';
import { Home, NO_PASTED, readChosen, type Chosen, type ChosenFiles, type PastedTexts } from './Home.tsx';

type Outcome =
  | { kind: 'cancelled' }
  /** `load`: a file of ours could not be loaded, so the network is the problem (Stage 10 Part B, decision 186). */
  | { kind: 'failed'; error: string; load?: true }
  | { kind: 'refused'; file: 'old' | 'new' | 'both'; message: string }
  /** A result the screen shows (the result screen's own top bar, Stage 11 Part G3, decision 204). */
  | {
    kind: 'result';
    changes: readonly never[];
    notices: readonly never[];
    fileDetails: {
      old: { name: string; sizeBytes: number; format: string };
      new: { name: string; sizeBytes: number; format: string };
    };
  };
const compare = vi.fn(async (..._args: unknown[]): Promise<Outcome> => ({ kind: 'cancelled' }));
vi.mock('./comparer.ts', () => ({ formatSize, comparer: {
  compare: (...args: unknown[]) => compare(...args),
  cancel: () => {},
  release: () => {},
} }));

/**
 * The page's own matchMedia, before the tests give it one (the test screen, jsdom, has none).
 */
const ownMatchMedia = window.matchMedia;

afterEach(() => {
  cleanup();
  compare.mockClear();
  // The page's own width and its own matchMedia go back to what they were.
  window.innerWidth = 1024;
  if (ownMatchMedia) window.matchMedia = ownMatchMedia;
  else delete (window as unknown as { matchMedia?: unknown }).matchMedia;
});

/**
 * The width the page pretends to be, and the matchMedia the site's own hook reads.
 *
 * The home screen measures the page's width to know whether the four cards sit in one row (a
 * desktop, where the groups open in one panel under the row) or one per row (a phone, where they
 * open inside the card): the owner's answer of 2026-11-29, question 12.17.
 */
function atWidth(width: number): void {
  window.innerWidth = width;
  window.matchMedia = ((query: string) => ({
    matches: /min-width:\s*(\d+)px/.test(query) ? width >= Number(/min-width:\s*(\d+)px/.exec(query)![1]) : false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

/**
 * The formats the open group shows, read from the page: in the panel (a desktop) or inside the
 * card (a phone).
 */
function theFormatsOnScreen(): string[] {
  const panel = document.querySelector('.formats__panel');
  const list = panel
    ? panel.querySelector('.format-card__formats-list')
    : document.querySelector('.format-card__group .format-card__formats-list');
  return list ? Array.from(list.querySelectorAll('li')).map((li) => li.textContent?.trim() ?? '') : [];
}

/** A tiny PDF's bytes: enough for the front desk, which looks only at the header. */
const pdfBytes = (body: string) => new TextEncoder().encode(`%PDF-1.7\n${body}\n%%EOF\n`);

async function chosen(name: string, body: string): Promise<Chosen> {
  const read = await readChosen(new File([pdfBytes(body)], name, { type: 'application/pdf' }), name.startsWith('old') ? 'old' : 'new');
  if ('kind' in read) throw new Error(read.message);
  return read;
}

async function run(oldBody: string, newBody: string) {
  const files = { old: await chosen('old.pdf', oldBody), new: await chosen('new.pdf', newBody) };
  render(<Home files={files} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
  fireEvent.click(screen.getByRole('button', { name: /Compare Files/ }));
  await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
  return compare.mock.calls[0]!;
}

describe('Home: the Compare Files button (Stage 11 Part G3, decision 204)', () => {
  it('it is off until both files are chosen, and a click on it does nothing', async () => {
    /** A home screen that keeps the two files, as the site does. */
    function Harness() {
      const [state, setState] = useState<ChosenFiles>({ old: undefined, new: undefined });
      return <Home files={state} setFiles={(update) => setState(update)} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />;
    }
    const { container } = render(<Harness />);
    const button = screen.getByRole('button', { name: /Compare Files/ }) as HTMLButtonElement;
    // Nothing is chosen: the button is off (IN-7), and clicking it does nothing at all.
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(compare).not.toHaveBeenCalled();
    // One file is chosen: still off.
    const inputs = container.querySelectorAll('input[type="file"]');
    Object.defineProperty(inputs[0]!, 'files', { value: [new File([pdfBytes('1 0 obj << >> endobj')], 'old.pdf', { type: 'application/pdf' })] });
    fireEvent.change(inputs[0]!);
    await waitFor(() => expect(screen.getByRole('button', { name: /New version: Click to upload/ })).toBeTruthy());
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(compare).not.toHaveBeenCalled();
    // Both files are chosen: the button is on, and the comparison runs.
    const both = container.querySelectorAll('input[type="file"]');
    Object.defineProperty(both[1]!, 'files', { value: [new File([pdfBytes('2 0 obj << >> endobj')], 'new.pdf', { type: 'application/pdf' })] });
    fireEvent.change(both[1]!);
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
  });
});

describe('the top bar (Stage 11 Part G3, decision 204)', () => {
  /** The names of the controls of the top bar, in the order they are in the page. */
  const bar = (container: HTMLElement) =>
    Array.from(container.querySelector('.topbar__actions')!.children).map((child) =>
      child.getAttribute('aria-label') ?? child.textContent?.trim() ?? '');

  it('the home screen shows the moon first, then About, then Privacy (the mockup\'s order)', () => {
    const { container } = render(<App />);
    expect(bar(container)).toEqual(['Switch to dark mode', 'About', 'Privacy']);
  });

  it('the result screen\'s top bar is unchanged: Home, New Comparison, then the moon', async () => {
    compare.mockResolvedValueOnce({
      kind: 'result', changes: [], notices: [],
      fileDetails: {
        old: { name: 'old.pdf', sizeBytes: 1000, format: 'pdf' },
        new: { name: 'new.pdf', sizeBytes: 1000, format: 'pdf' },
      },
    });
    const { container } = render(<App />);
    const chosenFiles = [['1 0 obj << >> endobj', 'old.pdf'], ['2 0 obj << >> endobj', 'new.pdf']] as const;
    for (const [index, [body, name]] of chosenFiles.entries()) {
      const input = container.querySelectorAll('input[type="file"]')[index] as HTMLInputElement;
      Object.defineProperty(input, 'files', { value: [new File([pdfBytes(body)], name, { type: 'application/pdf' })] });
      fireEvent.change(input);
    }
    await waitFor(() => expect((screen.getByRole('button', { name: /Compare Files/ }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: /Compare Files/ }));
    await waitFor(() => expect(container.querySelector('main.results')).toBeTruthy());
    expect(bar(container)).toEqual(['Home', 'New Comparison', 'Switch to dark mode']);
  });
});

describe('Home: the name of the upload buttons (Stage 11 Part F, decision 201)', () => {
  it('the name a screen reader reads starts with the words that are on the button (WCAG 2.5.3)', () => {
    render(<Home files={{ old: undefined, new: undefined }} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    for (const [title, hint] of [['Old version', 'Old file (previous version)'], ['New version', 'New file (current version)']]) {
      const button = screen.getByRole('button', { name: `${title}: Click to upload or drag and drop ${hint}` });
      // The words on the button are the words in the name.
      const shown = button.textContent!.replace(/\s+/g, ' ').trim();
      expect(shown).toBe('Click to upload or drag and drop ' + hint);
      expect(button.getAttribute('aria-label')!.replace(/^[^:]+: /, '')).toContain(shown);
    }
  });
});

describe('Home: the four cards of the "Supported formats" row (Stage 12 Part G)', () => {
  /** The home screen with no files chosen. */
  function home() {
    return render(<Home files={{ old: undefined, new: undefined }} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
  }
  /** The title of every card, in the order they are in the row. */
  const titles = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('.format-card')).map((card) => card.querySelector('.format-card__name')?.textContent?.trim() ?? '');

  // The tests of this block are on a desktop (1400 px), where the four cards sit in one row and
  // the groups open in one panel under the row (the owner's answer of 2026-11-29, question 12.17).
  beforeEach(() => atWidth(1400));

  it('the four cards are on the screen, in the order of the plan (section 9)', () => {
    const { container } = home();
    expect(titles(container)).toEqual(['Documents', 'Text & Code', 'Images', 'Vector']);
  });

  it('Documents shows only the formats it compares: PDF, DOCX, ODT, RTF and DOC; TXT and MD are under Text & Code (Stage 13 Part F)', () => {
    home();
    const documents = screen.getByRole('button', { name: 'Documents PDF DOCX ODT RTF DOC and more' });
    expect(documents.textContent!.replace(/\s+/g, ' ').trim()).toBe('Documents PDF DOCX ODT RTF DOC and more');
    // TXT and MD are nowhere on the closed Documents card.
    expect(documents.textContent).not.toContain('TXT');
    expect(documents.textContent).not.toContain('MD');
  });

  it('the two cards that open their groups are real buttons with aria-expanded, and their names start with the words on them', () => {
    home();
    for (const name of ['Documents PDF DOCX ODT RTF DOC and more', 'Text & Code TXT MD JS and more']) {
      const button = screen.getByRole('button', { name });
      expect(button.tagName).toBe('BUTTON');
      expect(button.getAttribute('aria-expanded')).toBe('false');
      // The name starts with the words that are on the card (WCAG 2.5.3).
      expect(name.startsWith(button.textContent!.replace(/\s+/g, ' ').trim())).toBe(true);
    }
  });

  it('Images and Vector are not buttons: they open nothing', () => {
    const { container } = home();
    expect(screen.queryByRole('button', { name: /Images/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Vector/ })).toBeNull();
    // Their formats are on the card, and there is no second level under them.
    const images = container.querySelectorAll('.format-card')[2]!;
    expect(Array.from(images.querySelectorAll('.format-card__formats span')).map((span) => span.textContent?.trim()))
      .toEqual(['PNG', 'JPG', 'JPEG', 'WEBP']);
    expect(images.querySelector('.format-card__groups')).toBeNull();
    expect(images.querySelector('button')).toBeNull();
  });

  it('one level is open at a time, and tapping an open card closes it', () => {
    home();
    const documents = screen.getByRole('button', { name: /^Documents/ });
    const code = screen.getByRole('button', { name: /^Text & Code/ });
    fireEvent.click(documents);
    expect(documents.getAttribute('aria-expanded')).toBe('true');
    // The other card opens: the first one closes.
    fireEvent.click(code);
    expect(code.getAttribute('aria-expanded')).toBe('true');
    expect(documents.getAttribute('aria-expanded')).toBe('false');
    // Tapping the open card closes it.
    fireEvent.click(code);
    expect(code.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: 'Programming' })).toBeNull();
  });

  it('one group is open at a time', () => {
    home();
    fireEvent.click(screen.getByRole('button', { name: /^Text & Code/ }));
    const programming = screen.getByRole('button', { name: 'Programming' });
    const markup = screen.getByRole('button', { name: 'Web and markup' });
    expect(programming.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(programming);
    expect(programming.getAttribute('aria-expanded')).toBe('true');
    expect(markup.getAttribute('aria-expanded')).toBe('false');
    // The group button is a real button with its own aria-expanded.
    expect(programming.tagName).toBe('BUTTON');
    // Another group opens: the first one closes.
    fireEvent.click(markup);
    expect(markup.getAttribute('aria-expanded')).toBe('true');
    expect(programming.getAttribute('aria-expanded')).toBe('false');
  });

  it('the focus does not move when a card is opened', () => {
    home();
    const code = screen.getByRole('button', { name: /^Text & Code/ });
    code.focus();
    expect(document.activeElement).toBe(code);
    fireEvent.click(code);
    // The button is still the one that has the focus: opening the list does not move it.
    expect(document.activeElement).toBe(code);
    expect(code.getAttribute('aria-expanded')).toBe('true');
  });

  it('the Documents card opens the groups PDF and Word documents', () => {
    home();
    fireEvent.click(screen.getByRole('button', { name: /^Documents/ }));
    fireEvent.click(screen.getByRole('button', { name: 'PDF' }));
    expect(theFormatsOnScreen()).toEqual(['PDF']);
    // Stage 13 Part F: the group lists the four word-processing formats DiffDoc compares.
    fireEvent.click(screen.getByRole('button', { name: 'Word documents' }));
    expect(theFormatsOnScreen()).toEqual(['DOCX', 'ODT', 'RTF', 'DOC']);
  });

  it('on a desktop the groups open in ONE panel under the whole row of cards', () => {
    const { container } = home();
    fireEvent.click(screen.getByRole('button', { name: /^Text & Code/ }));
    const panel = container.querySelector('.formats__panel');
    expect(panel).toBeTruthy();
    // The six groups of the catalogue are in the panel.
    expect(panel!.querySelectorAll('.format-card__group-button').length).toBe(6);
    // The four cards stay one even row: the groups are NOT inside a card.
    expect(container.querySelector('.format-card .format-card__groups')).toBeNull();
    // The panel comes after the row of cards, so the keyboard follows the screen.
    const grid = container.querySelector('.formats__grid')!;
    expect(grid.compareDocumentPosition(panel!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The card that is open says so: aria-expanded, and the site's own mark.
    const code = screen.getByRole('button', { name: /^Text & Code/ });
    expect(code.getAttribute('aria-expanded')).toBe('true');
    expect(code.closest('.format-card')!.className).toContain('format-card--open');
  });

  it('the open group has a heading with its name, and its list of formats is tied to it', () => {
    const { container } = home();
    fireEvent.click(screen.getByRole('button', { name: /^Text & Code/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Programming' }));
    const heading = container.querySelector('.formats__panel-heading');
    // The heading says whose formats are below it.
    expect(heading?.textContent?.trim()).toBe('Programming');
    // The list is tied to that heading, so a screen reader says which group's formats it reads.
    const list = container.querySelector('.formats__panel .format-card__formats-list');
    expect(list?.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(heading?.id).toBeTruthy();
    // And the formats are there.
    expect(theFormatsOnScreen().length).toBe(CODE_FORMATS.filter((entry) => entry.group === PROGRAMMING).length);
  });

  it('on a phone (390 px) the groups open inside the card, and there is no panel', () => {
    atWidth(390);
    const { container } = home();
    fireEvent.click(screen.getByRole('button', { name: /^Text & Code/ }));
    // No panel on a phone: the list opens inside the card.
    expect(container.querySelector('.formats__panel')).toBeNull();
    const card = screen.getByRole('button', { name: /^Text & Code/ }).closest('.format-card')!;
    // The six groups of the catalogue are inside the card that was tapped.
    expect(card.querySelectorAll('.format-card__group-button').length).toBe(6);
    // And the formats of the open group are inside the card too.
    const programming = screen.getByRole('button', { name: 'Programming' });
    fireEvent.click(programming);
    expect(card.querySelectorAll('.format-card__formats-list li').length)
      .toBe(CODE_FORMATS.filter((entry) => entry.group === PROGRAMMING).length);
    // The list is tied to the group's own button, so a screen reader says whose formats it reads.
    const list = card.querySelector('.format-card__formats-list');
    expect(list?.getAttribute('aria-labelledby')).toBe(programming.id);
    expect(programming.id).toBeTruthy();
  });
});

describe('Home: the list of formats is the engine\'s own catalogue (Stage 12 Part G)', () => {
  /** The home screen with no files chosen. */
  function home() {
    return render(<Home files={{ old: undefined, new: undefined }} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
  }

  /**
   * The groups of the open Text & Code card, with the formats each one shows: the list on the
   * screen, read from the page itself.
   *
   * `width` chooses the layout: a desktop (1400 px) opens the groups in the panel under the row,
   * a phone (390 px) opens them inside the card.
   */
  function theListOnScreen(width: number): Map<string, string[]> {
    atWidth(width);
    home();
    fireEvent.click(screen.getByRole('button', { name: /^Text & Code/ }));
    const list = new Map<string, string[]>();
    for (const group of screen.getAllByRole('button').filter((button) => button.className === 'format-card__group-button')) {
      const name = group.textContent!.replace(/\s+/g, ' ').trim();
      fireEvent.click(group);
      list.set(name, theFormatsOnScreen());
    }
    return list;
  }

  /** The list on the screen is the whole catalogue, group by group. */
  function expectTheWholeCatalogue(onScreen: Map<string, string[]>) {
    // The six groups of the plan's section 4, in the catalogue's own order.
    expect([...onScreen.keys()]).toEqual(CODE_GROUPS.map((group) => group.name));
    for (const group of CODE_GROUPS) {
      const own = CODE_FORMATS.filter((entry) => entry.group === group.id).map((entry) => entry.label);
      expect(onScreen.get(group.name)).toEqual(own);
      // Every entry of the catalogue is listed once, and only once.
      expect(new Set(onScreen.get(group.name)).size).toBe(onScreen.get(group.name)!.length);
    }
    // And the whole list is the whole catalogue: no entry is left out.
    const listed = [...onScreen.values()].flat();
    expect(listed.length).toBe(CODE_FORMATS.length);
    expect(new Set(listed).size).toBe(CODE_FORMATS.length);
  }

  it('every entry of the catalogue is listed under its own group, exactly once', () => {
    expectTheWholeCatalogue(theListOnScreen(1400));
  });

  it('every format listed is one the engine accepts, and nothing listed is refused', () => {
    const onScreen = theListOnScreen(1400);
    const bytes = new TextEncoder().encode('One line.\nTwo lines.\n');
    for (const entry of CODE_FORMATS) {
      // The name a file of that format has: the ending, the whole name, or the tail of a name.
      const name = entry.key === 'ending' ? `old.${entry.ending}`
        : entry.key === 'name' ? entry.name
        : `old${entry.suffix}`;
      const checked = checkFiles({ name, bytes }, { name, bytes });
      // The engine accepts every format the catalogue holds.
      expect(checked.kind, `${entry.label} (${name})`).toBe('accepted');
      // And the list on the screen holds it.
      const listed = [...onScreen.values()].flat();
      expect(listed, entry.label).toContain(entry.label);
    }
    // Nothing is listed that the engine refuses: every name on the screen is a catalogue entry.
    const labels = new Set(CODE_FORMATS.map((entry) => entry.label));
    for (const group of onScreen.values()) {
      for (const format of group) expect(labels.has(format), format).toBe(true);
    }
  });

  it('the same list is inside the card on a phone (390 px)', () => {
    expectTheWholeCatalogue(theListOnScreen(390));
  });
});

describe('Home: which path a PDF pair takes', () => {
  it('byte-identical PDFs take the normal path: their bytes, no page workers', async () => {
    const [oldFile, newFile, , , pdf] = await run('1 0 obj << >> endobj', '1 0 obj << >> endobj');
    expect(oldFile).toHaveProperty('bytes');
    expect(newFile).toHaveProperty('bytes');
    expect(oldFile).not.toHaveProperty('blob');
    // No pdf.js folder, so no page workers; only the Word picture progress (decision 149 (o)) may be asked for.
    expect(pdf).not.toHaveProperty('assetBase');
  });

  it('different PDFs go to the page workers as Files, with the pdf.js folder', async () => {
    const [oldFile, newFile, , , pdf] = await run('1 0 obj << >> endobj', '2 0 obj << >> endobj');
    expect(oldFile).toHaveProperty('blob');
    expect(newFile).toHaveProperty('blob');
    expect(pdf).toMatchObject({ assetBase: expect.stringMatching(/pdfjs\/$/) });
  });
});

describe('Home: the reading of the scanned pages (Stage 7 Part E, decision 14)', () => {
  /** A PDF pair whose comparison runs until the test ends it. */
  async function start() {
    let finish!: (outcome: { kind: 'cancelled' }) => void;
    compare.mockClear();
    compare.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const files = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: await chosen('new.pdf', '2 0 obj << >> endobj') };
    render(<Home files={files} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Compare Files/ }));
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
    const [, , , fraction, pdf] = compare.mock.calls[0]! as [unknown, unknown, unknown, (f: number) => void, {
      onScans: (info: { pages: number }) => void;
      onScanProgress: (progress: { done: number; pages: number }) => void;
    }];
    return { scans: pdf.onScans, progress: pdf.onScanProgress, fraction, finish: () => act(() => finish({ kind: 'cancelled' })) };
  }
  const bar = () => Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'));

  it('says how long the reading may take before it starts, and only when there are pages to read', async () => {
    const run = await start();
    expect(screen.queryByText(/may take about/)).toBeNull();
    act(() => run.scans({ pages: 4 }));
    expect(screen.getByText('Reading 4 scanned pages may take about 1 minute.')).toBeTruthy();
    // The time comes from the measured seconds a scanned page takes to read (SPEC decision 155).
    expect(MESSAGES.readingMayTake(4)).toBe('Reading 4 scanned pages may take about 1 minute.');
    expect(MESSAGES.readingMayTake(1)).toBe('Reading 1 scanned page may take about 1 minute.');
    expect(MESSAGES.readingMayTake(50)).toBe('Reading 50 scanned pages may take about 12 minutes.');
    run.finish();
  });

  it('promises no time when the pair has no scanned pages to read', async () => {
    const run = await start();
    act(() => run.scans({ pages: 0 }));
    expect(screen.queryByText(/may take about/)).toBeNull();
    run.finish();
  });

  it('counts the pages it reads, in the style of the page reading line', async () => {
    const run = await start();
    act(() => run.scans({ pages: 4 }));
    const seen: number[] = [];
    for (let done = 0; done <= 4; done++) {
      act(() => run.progress({ done, pages: 4 }));
      expect(screen.getByText(`Reading pages: ${done} of 4`)).toBeTruthy();
      seen.push(bar());
    }
    // The bar moves with the reading: each page read moves it by an equal share, up to near the end.
    expect(seen).toEqual([5, 27, 50, 73, 95]);
    run.finish();
  });

  it('the bar is never past the half while the first scanned page is being read', async () => {
    for (const pages of [1, 2, 7, 50]) {
      const run = await start();
      act(() => run.scans({ pages }));
      act(() => run.progress({ done: 1, pages }));
      expect(screen.getByText(`Reading pages: 1 of ${pages}`)).toBeTruthy();
      expect(bar()).toBeLessThanOrEqual(50);
      run.finish();
      await waitFor(() => expect(screen.getByText(MESSAGES.cancelled)).toBeTruthy());
      cleanup();
    }
  });

  it('the bar of a pair with no scanned pages is the reading of the pages, as before', async () => {
    const run = await start();
    // The pages of a pair take 0.8 of the bar, and the text comparison the rest.
    act(() => run.fraction(0.4));
    expect(bar()).toBe(88);
    run.finish();
  });

  it('Cancel stays there while the pages are read, and stops the comparison', async () => {
    const run = await start();
    act(() => run.scans({ pages: 4 }));
    act(() => run.progress({ done: 1, pages: 4 }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    run.finish();
    await waitFor(() => expect(screen.getByText(MESSAGES.cancelled)).toBeTruthy());
  });
});

describe('Home: a comparison that failed inside the engine', () => {
  it('shows the plain section 8 message, never the engine\'s own words (a page worker that stopped, R6)', async () => {
    compare.mockResolvedValueOnce({ kind: 'failed', error: 'A page worker stopped: Out of memory' });
    await run('1 0 obj << >> endobj', '2 0 obj << >> endobj');
    expect(await screen.findByText(MESSAGES.unsafe)).toBeTruthy();
    expect(screen.queryByText(/Out of memory/)).toBeNull();
  });
});

describe('Home: a pair refused as a whole (Stage 7 polish)', () => {
  /** The two files of the pair, and a home screen that keeps them. */
  function Harness({ files }: { files: ChosenFiles }) {
    const [state, setState] = useState(files);
    return <Home files={state} setFiles={(update) => setState(update)} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />;
  }

  const button = () => screen.getByRole('button', { name: /Compare Files/ }) as HTMLButtonElement;
  /** The file input of a side: the old one first, the new one second. */
  const inputOf = (container: HTMLElement, side: 0 | 1) =>
    container.querySelectorAll('input[type="file"]')[side] as HTMLInputElement;
  const choose = (input: HTMLInputElement, file: File) => {
    Object.defineProperty(input, 'files', { value: [file] });
    fireEvent.change(input);
  };

  it('the Compare Files button is off after the pair is refused, and comes back when a file is changed', async () => {
    compare.mockResolvedValueOnce({ kind: 'refused', file: 'old', message: MESSAGES.tooManyScannedPages(51) });
    const files = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: await chosen('new.pdf', '2 0 obj << >> endobj') };
    const { container } = render(<Harness files={files} />);
    expect(button().disabled).toBe(false);
    fireEvent.click(button());
    // The refusal of the whole pair: the message of the owner's wording.
    expect(await screen.findByText(MESSAGES.tooManyScannedPages(51))).toBeTruthy();
    // The button is off, and it looks off (the site's own disabled style).
    expect(button().disabled).toBe(true);
    expect(button().className).toBe('compare-button');
    // A file changed: the button may be pressed again.
    choose(inputOf(container, 0), new File([pdfBytes('3 0 obj << >> endobj')], 'other.pdf', { type: 'application/pdf' }));
    await waitFor(() => expect(button().disabled).toBe(false));
  });

  it('the button is off after the front desk refuses the pair, and comes back when a file is changed', async () => {
    const read = await readChosen(new File(['One.'], 'new.txt', { type: 'text/plain' }), 'new');
    if ('kind' in read) throw new Error(read.message);
    const files = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: read };
    const { container } = render(<Harness files={files} />);
    fireEvent.click(button());
    // The front desk refuses the pair: a PDF against a text file cannot be paired.
    expect(await screen.findByText(MESSAGES.cannotPair)).toBeTruthy();
    expect(button().disabled).toBe(true);
    // A file changed: the pair can be paired now, so the button may be pressed again.
    choose(inputOf(container, 1), new File([pdfBytes('3 0 obj << >> endobj')], 'other.pdf', { type: 'application/pdf' }));
    await waitFor(() => expect(button().disabled).toBe(false));
  });
});

describe('Home: the page lets go of a PDF pair\'s bytes (Stage 10 Part E)', () => {
  /** A home screen that keeps the two files, as the site does. */
  function Harness({ files, onFiles }: { files: ChosenFiles; onFiles?: (files: ChosenFiles) => void }) {
    const [state, setState] = useState(files);
    return <Home files={state} setFiles={(update) => { setState((now) => { const next = update(now); onFiles?.(next); return next; }); }} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />;
  }
  const button = () => screen.getByRole('button', { name: /Compare Files/ }) as HTMLButtonElement;

  it('the bytes of a PDF pair are let go when it is compared, and the size on screen stays', async () => {
    const files = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: await chosen('new.pdf', '2 0 obj << >> endobj') };
    const size = formatSize(files.old!.file.size);
    let now: ChosenFiles = files;
    render(<Harness files={files} onFiles={(next) => { now = next; }} />);
    // The size on screen is the file's own size.
    expect(screen.getByRole('button', { name: `Old version: old.pdf ${size} · PDF. Click to choose a different file or drag and drop.` })).toBeTruthy();
    fireEvent.click(button());
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
    // The comparison is the PDF one: the Files go to the page workers.
    expect(compare.mock.calls[0]![0]).toHaveProperty('blob');
    // The page holds no copy of the bytes any more, and the file is still there.
    await waitFor(() => expect(now.old!.input.bytes.length).toBe(0));
    expect(now.new!.input.bytes.length).toBe(0);
    expect(now.old!.file.name).toBe('old.pdf');
    expect(screen.getByRole('button', { name: `Old version: old.pdf ${size} · PDF. Click to choose a different file or drag and drop.` })).toBeTruthy();
  });

  it('the bytes are read again when the same pair is compared again', async () => {
    const files = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: await chosen('new.pdf', '2 0 obj << >> endobj') };
    let now: ChosenFiles = files;
    render(<Harness files={files} onFiles={(next) => { now = next; }} />);
    fireEvent.click(button());
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(now.old!.input.bytes.length).toBe(0));
    // The same pair, compared again: the bytes are read again for the checks, and the comparison runs.
    fireEvent.click(button());
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(2));
    expect(compare.mock.calls[1]![0]).toHaveProperty('blob');
    await waitFor(() => expect(now.old!.input.bytes.length).toBe(0));
  });

  it('the bytes of a pair that is not a PDF pair stay', async () => {
    const oldRead = await readChosen(new File(['One.'], 'old.txt', { type: 'text/plain' }), 'old');
    const newRead = await readChosen(new File(['Two.'], 'new.txt', { type: 'text/plain' }), 'new');
    if ('kind' in oldRead || 'kind' in newRead) throw new Error('a text file is not refused');
    const files = { old: oldRead, new: newRead };
    let now: ChosenFiles = files;
    render(<Harness files={files} onFiles={(next) => { now = next; }} />);
    fireEvent.click(button());
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
    expect(now.old!.input.bytes.length).toBeGreaterThan(0);
    expect(now.new!.input.bytes.length).toBeGreaterThan(0);
  });
});

describe('Home: a file that cannot be read any more (Stage 10 Part E2)', () => {
  /** A File that cannot be read: it was changed, moved or deleted on the disk after it was chosen. */
  function unreadable(name: string): File {
    const file = new File([pdfBytes('1 0 obj << >> endobj')], name, { type: 'application/pdf' });
    const fail = () => Promise.reject(new Error('The file could not be read.'));
    Object.defineProperty(file, 'arrayBuffer', { value: fail });
    Object.defineProperty(file, 'slice', { value: () => ({ arrayBuffer: fail }) });
    return file;
  }

  it('the second press says the file could not be read, and the page is not stuck', async () => {
    // The bytes of a PDF pair were let go when it was compared (Stage 10 Part E), so the same pair
    // compared again reads the files again. This one cannot be read any more.
    const files = {
      old: { input: { name: 'old.pdf', bytes: new Uint8Array(0) }, file: unreadable('old.pdf'), type: 'PDF' } as Chosen,
      new: { input: { name: 'new.pdf', bytes: new Uint8Array(0) }, file: unreadable('new.pdf'), type: 'PDF' } as Chosen,
    };
    render(<Home files={files} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Compare Files/ }));
    expect(await screen.findByText(MESSAGES.fileUnreadable)).toBeTruthy();
    // The file is not damaged: it says the file could not be read.
    expect(screen.queryByText(MESSAGES.damaged)).toBeNull();
    // No comparison ran, and the page is free again: the button is there and it is on.
    expect(compare).not.toHaveBeenCalled();
    expect((screen.getByRole('button', { name: /Compare Files/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('a file chosen and then taken away says the same, and its box is left empty', async () => {
    function Harness({ files }: { files: ChosenFiles }) {
      const [state, setState] = useState(files);
      return <Home files={state} setFiles={(update) => setState(update)} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />;
    }
    const files = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: undefined };
    const { container } = render(<Harness files={files} />);
    const input = container.querySelectorAll('input[type="file"]')[1] as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [unreadable('new.pdf')] });
    fireEvent.change(input);
    expect(await screen.findByText(MESSAGES.fileUnreadable)).toBeTruthy();
    // The box of the file that could not be read is empty: it is not shown as chosen.
    expect(screen.queryByRole('button', { name: /New version: new\.pdf/ })).toBeNull();
  });
});

describe('Home: a PDF pair whose pages are drawn as pictures (Stage 6 Part E, decision 145)', () => {
  it('shows the result so far with its picture progress, then the whole result in its place', async () => {
    const early = { kind: 'result', changes: [], fileDetails: {}, notices: [] };
    const whole = { kind: 'result', changes: [], fileDetails: {}, notices: [MESSAGES.noDifferences] };
    compare.mockImplementationOnce(async (...args: unknown[]) => {
      const pdf = args[4] as { onEarly: (r: unknown, p: unknown) => void; onPictures: (p: unknown) => void };
      pdf.onEarly(early, { done: 0, pairs: 2 });
      pdf.onPictures({ done: 1, pairs: 2 });
      return whole as never;
    });
    const shown: [unknown, unknown][] = [];
    const files = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: await chosen('new.pdf', '2 0 obj << >> endobj') };
    render(<Home files={files} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={(r, replaces) => shown.push([r, replaces])} />);
    fireEvent.click(screen.getByRole('button', { name: /Compare Files/ }));
    await waitFor(() => expect(shown).toHaveLength(3));
    expect(shown[0]).toEqual([{ ...early, pending: { done: 0, pairs: 2 } }, undefined]);
    expect(shown[1]).toEqual([{ ...early, pending: { done: 1, pairs: 2 } }, shown[0]![0]]);
    expect(shown[2]![0]).toBe(whole);
    expect(shown[2]![1]).toBe(shown[1]![0]);
  });

  it('a failure after the result so far was shown goes back with the section 8 message; a cancel (the user left) does nothing', async () => {
    const early = { kind: 'result', changes: [], fileDetails: {}, notices: [] };
    for (const [outcome, expected] of [[{ kind: 'failed', error: 'x' }, [{ message: MESSAGES.unsafe }]], [{ kind: 'cancelled' }, []]] as const) {
      compare.mockImplementationOnce(async (...args: unknown[]) => {
        (args[4] as { onEarly: (r: unknown, p: unknown) => void }).onEarly(early, { done: 0, pairs: 1 });
        return outcome as never;
      });
      const stopped: unknown[] = [];
      const files = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: await chosen('new.pdf', '2 0 obj << >> endobj') };
      const { unmount } = render(<Home files={files} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} onStopped={(why) => stopped.push(why)} />);
      fireEvent.click(screen.getByRole('button', { name: /Compare Files/ }));
      await waitFor(() => expect(compare).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(stopped).toEqual(expected);
      unmount();
      compare.mockClear();
    }
  });

  it('opens with the message of a comparison that stopped after its result so far', async () => {
    const files = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: await chosen('new.pdf', '2 0 obj << >> endobj') };
    render(<Home files={files} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} stopped={{ message: MESSAGES.unsafe }} />);
    expect(screen.getByRole('alert').textContent).toBe(MESSAGES.unsafe);
  });
});

describe('Home: the progress line of a Word pair\'s picture step (decision 149 (o))', () => {
  const txt = async (name: string, text: string): Promise<Chosen> => {
    const read = await readChosen(new File([text], name, { type: 'text/plain' }), name.startsWith('old') ? 'old' : 'new');
    if ('kind' in read) throw new Error(read.message);
    return read;
  };
  /** Starts a comparison whose engine is driven by hand: `progress` and `pictures` are what the worker would send. */
  async function start() {
    let finish!: (outcome: { kind: 'cancelled' }) => void;
    compare.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const files = { old: await txt('old.txt', 'One.'), new: await txt('new.txt', 'Two.') };
    render(<Home files={files} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Compare Files/ }));
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
    const [, , , progress, more] = compare.mock.calls[0]! as [unknown, unknown, unknown, (f: number) => void, { onWordPictures: (p: { done: number; pairs: number }) => void }];
    return { progress, pictures: more.onWordPictures, finish: () => act(() => finish({ kind: 'cancelled' })) };
  }
  const bar = () => Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'));

  it('shows "Comparing pictures: N of M done" and moves the bar one step per pair, never back', async () => {
    const run = await start();
    act(() => run.progress(0.2));
    expect(screen.queryByText(/Comparing pictures/)).toBeNull();
    const seen: number[] = [];
    for (let done = 0; done <= 4; done++) {
      act(() => run.pictures({ done, pairs: 4 }));
      expect(screen.getByText(`Comparing pictures: ${done} of 4 done`)).toBeTruthy();
      seen.push(bar());
      // A late, lower progress message from the worker never moves the bar back.
      act(() => run.progress(0.2));
      expect(bar()).toBe(seen.at(-1));
    }
    expect(seen).toEqual([20, 23, 25, 28, 30]);
    act(() => run.progress(0.6));
    expect(bar()).toBe(60);
    run.finish();
  });

  it('shows no picture line when no pair needs comparing', async () => {
    const run = await start();
    for (const f of [0.05, 0.2, 0.3, 0.9]) act(() => run.progress(f));
    expect(screen.getByText('Comparing your files…')).toBeTruthy();
    expect(screen.queryByText(/Comparing pictures/)).toBeNull();
    run.finish();
  });

  it('Cancel stays there during the picture step', async () => {
    const run = await start();
    act(() => run.pictures({ done: 1, pairs: 3 }));
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    run.finish();
    await waitFor(() => expect(screen.getByText(MESSAGES.cancelled)).toBeTruthy());
  });
});

describe('Home: the About page (Stage 7 Part F)', () => {
  it('lists every known limit of reading scanned pages, in plain words', () => {
    const { container } = render(<Home files={{ old: undefined, new: undefined }} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    const about = container.querySelector('#about');
    expect(about).toBeTruthy();
    const lines = Array.from(about!.querySelectorAll('li')).map((li) => li.textContent?.trim() ?? '');
    expect(lines).toEqual([...MESSAGES.knownLimits]);
    // 26 lines since Stage 13 Part F (the owner's DOC line of 13.23 and the two matching lines
    // for what the ODT and RTF readers leave out).
    expect(lines.length).toBe(26);
    // No line is written twice (Stage 10 Part F2, decision 195).
    expect(new Set(lines).size).toBe(lines.length);
  });

  it('shows the four headings, each one openable, with every line inside one of them (decision 198)', () => {
    const { container } = render(<Home files={{ old: undefined, new: undefined }} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    const groups = Array.from(container.querySelectorAll('#about details'));
    // The four headings of the owner's answer (plan section 10 item 8).
    expect(groups.map((group) => group.querySelector('summary')?.textContent)).toEqual(['Scanned pages', 'Pictures', 'Files and sizes', 'Word']);
    // Each heading is a native summary, so it works with the keyboard and with a screen reader.
    expect(groups.every((group) => group.querySelector('summary')?.tagName === 'SUMMARY')).toBe(true);
    // Closed by default: the phone shows four short lines and every limit is one click away.
    expect(groups.every((group) => !(group as HTMLDetailsElement).open)).toBe(true);
    // Every line is inside exactly one group, and no line is lost.
    const lines = Array.from(container.querySelectorAll('#about li')).map((li) => li.textContent?.trim() ?? '');
    expect(lines).toEqual([...MESSAGES.knownLimits]);
    // 26 lines since Stage 13 Part F (the owner's DOC line of 13.23 and the two matching lines
    // for what the ODT and RTF readers leave out).
    expect(lines.length).toBe(26);
    for (const group of groups) {
      const own = Array.from(group.querySelectorAll('li')).map((li) => li.textContent?.trim() ?? '');
      expect(own.length).toBeGreaterThan(0);
      for (const line of own) expect(lines.filter((other) => other === line).length).toBe(1);
    }
  });

  it('the top bar\'s About link points at the section with the limits', () => {
    const { container } = render(<Home files={{ old: undefined, new: undefined }} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    expect(container.querySelector('#about h2')?.textContent).toBe(MESSAGES.aboutTitle);
  });
});

describe('the About and Privacy sections (Stage 11 Part C, decision 199)', () => {
  /** The home screen with the two sections, and no files chosen. */
  function sections() {
    const { container } = render(<Home files={{ old: undefined, new: undefined }} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    const about = container.querySelector('#about');
    const privacy = container.querySelector('#privacy');
    expect(about).toBeTruthy();
    expect(privacy).toBeTruthy();
    return { container, about: about!, privacy: privacy! };
  }

  it('the top bar\'s About and Privacy links both go to a section that exists', () => {
    render(<App />);
    for (const href of ['#about', '#privacy']) {
      const link = document.querySelector(`a[href="${href}"]`);
      expect(link).toBeTruthy();
      // The link goes to a section that is on the page.
      expect(document.getElementById(href.slice(1))).toBeTruthy();
    }
  });

  it('the Privacy section shows the "How to check this yourself" text word for word', () => {
    const { privacy } = sections();
    // Word for word: it is a paragraph of its own, with nothing added to it.
    const paragraphs = Array.from(privacy.querySelectorAll('p')).map((p) => p.textContent);
    expect(paragraphs).toContain(MESSAGES.howToCheckYourself);
  });

  it('no line of the Known limits is written twice on the page', () => {
    const { container } = sections();
    const items = Array.from(container.querySelectorAll('li')).map((li) => li.textContent?.trim() ?? '');
    // Every line is there, once.
    for (const line of MESSAGES.knownLimits) {
      expect(items.filter((item) => item === line).length).toBe(1);
    }
    expect(items.filter((item) => MESSAGES.knownLimits.includes(item)).length).toBe(MESSAGES.knownLimits.length);
  });

  it('the page promises nothing about working offline', () => {
    const { container } = sections();
    const text = container.textContent ?? '';
    // A sentence that promises the site works offline, or without a connection.
    const promise = /works?\s+(offline|without\s+(the\s+)?internet)|without\s+(the\s+)?internet|no\s+internet|not\s+need\s+(the\s+)?internet|offline\s+(mode|copy|version)|use\s+(it|diffdoc)\s+offline/i;
    expect(promise.test(text)).toBe(false);
    // Every sentence that mentions "offline" says nothing of the sort.
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      if (!/offline/i.test(sentence)) continue;
      expect(promise.test(sentence)).toBe(false);
    }
    // What it does say: it needs the internet to load its tools, and the files are never sent.
    expect(text).toContain(MESSAGES.privacyInternet);
  });

  it('the About section says what DiffDoc does, the formats it compares and what it costs', () => {
    const { about } = sections();
    const text = about.textContent ?? '';
    expect(text).toContain(MESSAGES.aboutWhat);
    expect(text).toContain(MESSAGES.aboutFormats);
    expect(text).toContain(MESSAGES.aboutCost);
    // The formats, by name (Stage 12 Part H, the owner's answer 12.21; Stage 13 Part F, 13.21).
    for (const format of ['PDF', 'DOCX', 'DOC', 'ODT', 'RTF', 'plain text', 'Markdown', 'PNG', 'JPG', 'WEBP', 'SVG']) {
      expect(MESSAGES.aboutFormats).toContain(format);
    }
    // The button the user presses is named.
    expect(MESSAGES.aboutWhat).toContain('Compare Files');
  });

  it('every licence link is a file of our own site, and opens in a new tab', () => {
    const { privacy } = sections();
    const links = Array.from(privacy.querySelectorAll('a'));
    const licences = MESSAGES.loadedTools.flatMap((tool) => tool.licences);
    expect(links.length).toBe(licences.length);
    expect(Array.from(links).map((link) => link.getAttribute('href'))).toEqual(
      licences.map((licence) => `${import.meta.env.BASE_URL}${licence.path}`),
    );
    for (const link of links) {
      const href = link.getAttribute('href') ?? '';
      // Our own site, and never another one.
      expect(href.startsWith('/')).toBe(true);
      expect(href).not.toMatch(/^[a-z]+:/i);
      // The licence opens beside the page, so the chosen files are not lost.
      expect(link.getAttribute('target')).toBe('_blank');
    }
  });
});

describe('Home: a file of ours that could not be loaded (Stage 10 Part B, decision 186)', () => {
  /** A text pair, compared with the outcome the worker gives. */
  async function compareWith(outcome: Outcome) {
    compare.mockImplementationOnce(async () => outcome);
    const old = await readChosen(new File([new TextEncoder().encode('One.')], 'old.txt', { type: 'text/plain' }), 'old');
    const newer = await readChosen(new File([new TextEncoder().encode('Two.')], 'new.txt', { type: 'text/plain' }), 'new');
    if ('kind' in old || 'kind' in newer) throw new Error('the file was refused');
    const files = { old, new: newer };
    render(<Home files={files} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Compare Files/ }));
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
  }

  it('says that a part could not be loaded, and not that the file could not be opened safely', async () => {
    await compareWith({ kind: 'failed', error: 'Failed to fetch', load: true });
    expect(screen.getByText(MESSAGES.partNotLoaded)).toBeTruthy();
    expect(screen.queryByText(MESSAGES.unsafe)).toBeNull();
    expect(MESSAGES.partNotLoaded).toBe("DiffDoc couldn't load a part it needs. Check your internet connection and try again. Your files were not sent anywhere.");
  });

  it('keeps the old message when the engine broke for another reason', async () => {
    await compareWith({ kind: 'failed', error: 'something else' });
    expect(screen.getByText(MESSAGES.unsafe)).toBeTruthy();
    expect(screen.queryByText(MESSAGES.partNotLoaded)).toBeNull();
  });

  it('a damaged file still says the file is damaged', async () => {
    await compareWith({ kind: 'refused', file: 'old', message: MESSAGES.damaged });
    expect(screen.getByText(MESSAGES.damaged)).toBeTruthy();
    expect(screen.queryByText(MESSAGES.partNotLoaded)).toBeNull();
  });
});

describe('Home: the type shown for a chosen file (Stage 12 Part H, the owner\'s answer 12.24)', () => {
  /** A chosen file, read the way the site reads it. */
  const textFile = async (name: string, body: string): Promise<Chosen> => {
    const read = await readChosen(new File([body], name), name.startsWith('old') ? 'old' : 'new');
    if ('kind' in read) throw new Error(read.message);
    return read;
  };

  it('the upload box shows the file\'s own name: a .py file reads Python', async () => {
    const files = { old: await textFile('old.py', 'def add(a, b):\n    return a + b\n'), new: await textFile('new.py', 'def add(a, b):\n    return a + c\n') };
    const size = formatSize(files.old!.file.size);
    render(<Home files={files} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    // "32 bytes · Python": the file's own name, not the family's.
    expect(screen.getByRole('button', { name: `Old version: old.py ${size} · Python. Click to choose a different file or drag and drop.` })).toBeTruthy();
    expect(screen.getByRole('button', { name: `New version: new.py ${size} · Python. Click to choose a different file or drag and drop.` })).toBeTruthy();
  });

  it('a plain text file still reads TXT, and a PDF still reads PDF', async () => {
    const text = { old: await textFile('old.txt', 'one\ntwo\n'), new: await textFile('new.txt', 'one\nthree\n') };
    const size = formatSize(text.old!.file.size);
    render(<Home files={text} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    expect(screen.getByRole('button', { name: `Old version: old.txt ${size} · TXT. Click to choose a different file or drag and drop.` })).toBeTruthy();
    cleanup();
    const pdf = { old: await chosen('old.pdf', '1 0 obj << >> endobj'), new: await chosen('new.pdf', '2 0 obj << >> endobj') };
    const pdfSize = formatSize(pdf.old!.file.size);
    render(<Home files={pdf} setFiles={() => {}} pasted={NO_PASTED} setPasted={() => {}} onResult={() => {}} />);
    expect(screen.getByRole('button', { name: `Old version: old.pdf ${pdfSize} · PDF. Click to choose a different file or drag and drop.` })).toBeTruthy();
  });
});

describe('Home: the paste path (Stage 12 Part F)', () => {
  const encode = (text: string) => new TextEncoder().encode(text);

  /** The home screen with the two pasted texts, as the page keeps them (Back keeps them). */
  function Harness({ onResult }: { onResult?: (result: unknown) => void }) {
    const [pasted, setPasted] = useState<PastedTexts>(NO_PASTED);
    return <Home files={{ old: undefined, new: undefined }} setFiles={() => {}}
      pasted={pasted} setPasted={(update) => setPasted(update)}
      onResult={(result) => onResult?.(result)} />;
  }
  /** The disclosure of the paste path. */
  const disclosure = (container: HTMLElement) => container.querySelector('details.paste') as HTMLDetailsElement;
  /** The two text areas, by the labels the owner chose (2026-11-28). */
  const oldBox = () => screen.getByLabelText(MESSAGES.pasteOldLabel) as HTMLTextAreaElement;
  const newBox = () => screen.getByLabelText(MESSAGES.pasteNewLabel) as HTMLTextAreaElement;
  /** The button of the paste path. */
  const pasteButton = () => screen.getByRole('button', { name: MESSAGES.pasteCompare }) as HTMLButtonElement;

  it('the disclosure is closed by default, and the upload boxes are the first thing on the screen', () => {
    const { container } = render(<Harness />);
    const details = disclosure(container);
    expect(details).toBeTruthy();
    // A native disclosure, worded the owner's way, closed by default.
    expect(details.querySelector('summary')?.tagName).toBe('SUMMARY');
    expect(details.querySelector('summary')?.textContent).toBe(MESSAGES.pasteInstead);
    expect(details.open).toBe(false);
    // The upload boxes are before it, and they are the mockup's, unchanged.
    const uploads = container.querySelector('.uploads')!;
    expect(uploads.compareDocumentPosition(details) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const [title, hint] of [['Old version', 'Old file (previous version)'], ['New version', 'New file (current version)']]) {
      expect(screen.getByRole('button', { name: `${title}: Click to upload or drag and drop ${hint}` })).toBeTruthy();
    }
    // The Compare Files button is where it was: after the two upload boxes.
    const button = screen.getByRole('button', { name: /Compare Files/ });
    expect(uploads.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the button is off until both boxes hold at least one character, and a click on it does nothing', () => {
    render(<Harness />);
    const button = pasteButton();
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(compare).not.toHaveBeenCalled();
    // Only the old box holds text: still off.
    fireEvent.change(oldBox(), { target: { value: 'One.' } });
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(compare).not.toHaveBeenCalled();
    // Both boxes hold text: on.
    fireEvent.change(newBox(), { target: { value: 'Two.' } });
    expect(button.disabled).toBe(false);
  });

  it('a text over the limit is refused with the message of a pasted text over its limit', () => {
    render(<Harness />);
    // A euro sign is three bytes in UTF-8, so the bytes and the characters of this text differ:
    // the limit is measured in bytes, not in characters.
    const over = '€'.repeat(Math.floor(LIMITS.textBytes / 3) + 1);
    expect(over.length).toBeLessThan(LIMITS.textBytes);
    expect(encode(over).length).toBeGreaterThan(LIMITS.textBytes);
    fireEvent.change(oldBox(), { target: { value: over } });
    // The message of a pasted text over its limit (Stage 12 Part H, the owner's answer 12.22):
    // it says "text", because there is no file.
    expect(screen.getByRole('alert').textContent).toBe(MESSAGES.pastedTextTooLarge(encode(over).length, LIMITS.textBytes));
    // The button is off, and the box is flagged the way a refused file is flagged.
    expect(pasteButton().disabled).toBe(true);
    expect(oldBox().closest('.paste__field')?.className).toContain('paste__field--flagged');
    // And no comparison ran.
    fireEvent.click(pasteButton());
    expect(compare).not.toHaveBeenCalled();
  });

  it('a pasted pair gives the same cards as the same two texts saved as .txt files', async () => {
    const oldText = 'The silver tower stands.\nThe clock tower fell in 1889.\n\nThe last line.\n';
    const newText = 'The silver tower stands.\nThe clock tower fell in 1888.\nA new sentence.\n\nThe last line.\n';
    // The engine's own answer for two .txt files...
    const asFiles = await compareFiles({ name: 'old.txt', bytes: encode(oldText) }, { name: 'new.txt', bytes: encode(newText) });
    // ...and for the two in-memory files of the paste path.
    const asPasted = await compareFiles(
      { name: `${MESSAGES.pastedOldName}.txt`, bytes: encode(oldText) },
      { name: `${MESSAGES.pastedNewName}.txt`, bytes: encode(newText) });
    expect(asFiles.kind).toBe('result');
    expect(asPasted.kind).toBe('result');
    if (asFiles.kind !== 'result' || asPasted.kind !== 'result') throw new Error('the engine gave no result');
    // The same cards, and the same notices.
    expect(asPasted.changes).toEqual(asFiles.changes);
    expect(asPasted.notices).toEqual(asFiles.notices);
    expect(asPasted.changes.length).toBeGreaterThan(0);
    // And the site sends the worker exactly those bytes, under the names the front desk needs.
    render(<Harness />);
    fireEvent.change(oldBox(), { target: { value: oldText } });
    fireEvent.change(newBox(), { target: { value: newText } });
    fireEvent.click(pasteButton());
    await waitFor(() => expect(compare).toHaveBeenCalledTimes(1));
    const [oldSent, newSent] = compare.mock.calls[0] as [{ name: string; bytes: Uint8Array }, { name: string; bytes: Uint8Array }];
    expect(oldSent.name).toBe(`${MESSAGES.pastedOldName}.txt`);
    expect(newSent.name).toBe(`${MESSAGES.pastedNewName}.txt`);
    expect(Array.from(oldSent.bytes)).toEqual(Array.from(encode(oldText)));
    expect(Array.from(newSent.bytes)).toEqual(Array.from(encode(newText)));
  });

  it('the result shows the names "Pasted old text" and "Pasted new text"', async () => {
    // The outcome the engine gives for the two in-memory files: the names end in ".txt", because
    // the front desk recognises a file by its ending.
    const outcome = await compareFiles(
      { name: `${MESSAGES.pastedOldName}.txt`, bytes: encode('One.') },
      { name: `${MESSAGES.pastedNewName}.txt`, bytes: encode('Two.') });
    if (outcome.kind !== 'result') throw new Error('the engine gave no result');
    expect(outcome.fileDetails.old.name).toBe(`${MESSAGES.pastedOldName}.txt`);
    compare.mockResolvedValueOnce(outcome as never);
    const shown: { fileDetails: { old: { name: string }; new: { name: string } } }[] = [];
    render(<Harness onResult={(result) => shown.push(result as never)} />);
    fireEvent.change(oldBox(), { target: { value: 'One.' } });
    fireEvent.change(newBox(), { target: { value: 'Two.' } });
    fireEvent.click(pasteButton());
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0]!.fileDetails.old.name).toBe('Pasted old text');
    expect(shown[0]!.fileDetails.new.name).toBe('Pasted new text');
  });

  it('two identical texts give the same identical message a file pair gives', async () => {
    const outcome = await compareFiles(
      { name: `${MESSAGES.pastedOldName}.txt`, bytes: encode('One.') },
      { name: `${MESSAGES.pastedNewName}.txt`, bytes: encode('One.') });
    if (outcome.kind !== 'result') throw new Error('the engine gave no result');
    compare.mockResolvedValueOnce(outcome as never);
    const shown: { notices: readonly string[] }[] = [];
    render(<Harness onResult={(result) => shown.push(result as never)} />);
    fireEvent.change(oldBox(), { target: { value: 'One.' } });
    fireEvent.change(newBox(), { target: { value: 'One.' } });
    fireEvent.click(pasteButton());
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(shown[0]!.notices).toEqual([MESSAGES.identical]);
  });

  it('Back keeps the two texts in their boxes', async () => {
    compare.mockResolvedValueOnce({
      kind: 'result', changes: [], notices: [],
      fileDetails: {
        old: { name: `${MESSAGES.pastedOldName}.txt`, sizeBytes: 4, format: 'txt' },
        new: { name: `${MESSAGES.pastedNewName}.txt`, sizeBytes: 4, format: 'txt' },
      },
    } as never);
    render(<App />);
    fireEvent.change(screen.getByLabelText(MESSAGES.pasteOldLabel), { target: { value: 'One.' } });
    fireEvent.change(screen.getByLabelText(MESSAGES.pasteNewLabel), { target: { value: 'Two.' } });
    fireEvent.click(screen.getByRole('button', { name: MESSAGES.pasteCompare }));
    await waitFor(() => expect(document.querySelector('main.results')).toBeTruthy());
    // Back: the home screen, with the two texts in their boxes.
    fireEvent.click(screen.getByRole('button', { name: 'Back to your files' }));
    await waitFor(() => expect(screen.getByLabelText(MESSAGES.pasteOldLabel)).toBeTruthy());
    expect((screen.getByLabelText(MESSAGES.pasteOldLabel) as HTMLTextAreaElement).value).toBe('One.');
    expect((screen.getByLabelText(MESSAGES.pasteNewLabel) as HTMLTextAreaElement).value).toBe('Two.');
    // The disclosure is open, so the texts are on the screen.
    expect((document.querySelector('details.paste') as HTMLDetailsElement).open).toBe(true);
  });

  it('New Comparison empties the two boxes', async () => {
    compare.mockResolvedValueOnce({
      kind: 'result', changes: [], notices: [],
      fileDetails: {
        old: { name: `${MESSAGES.pastedOldName}.txt`, sizeBytes: 4, format: 'txt' },
        new: { name: `${MESSAGES.pastedNewName}.txt`, sizeBytes: 4, format: 'txt' },
      },
    } as never);
    render(<App />);
    fireEvent.change(screen.getByLabelText(MESSAGES.pasteOldLabel), { target: { value: 'One.' } });
    fireEvent.change(screen.getByLabelText(MESSAGES.pasteNewLabel), { target: { value: 'Two.' } });
    fireEvent.click(screen.getByRole('button', { name: MESSAGES.pasteCompare }));
    await waitFor(() => expect(document.querySelector('main.results')).toBeTruthy());
    // New Comparison: the texts are released, as the chosen files are (PRV-6).
    fireEvent.click(screen.getByRole('button', { name: 'New Comparison' }));
    await waitFor(() => expect(screen.getByLabelText(MESSAGES.pasteOldLabel)).toBeTruthy());
    expect((screen.getByLabelText(MESSAGES.pasteOldLabel) as HTMLTextAreaElement).value).toBe('');
    expect((screen.getByLabelText(MESSAGES.pasteNewLabel) as HTMLTextAreaElement).value).toBe('');
    expect((document.querySelector('details.paste') as HTMLDetailsElement).open).toBe(false);
  });
});
