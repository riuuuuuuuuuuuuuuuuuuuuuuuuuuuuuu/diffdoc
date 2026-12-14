// The results screen from docs/mockup.jpg, with what SPEC section 12 adds to
// it for Stage 3: the change list (RES-2), previous and next (NAV-1 to NAV-3),
// the "no differences found" state (RES-5) and "Processed on your device"
// (PRV-4). Everything shown comes from the engine: the cards, the summary
// wording and the document view.
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import {
  CONTENT_TYPES, MESSAGES, RASTER_FORMATS, SENSITIVITY, SENSITIVITY_MAX, SENSITIVITY_MIN, extensionOf, fileDetailRows, formatLocation, isLoadFailure, summarize, summaryLine,
  type ChangeCard, type CompareOptions, type ContentType, type FileFormat, type HiddenCounts, type Marker, type PicturesProgress, type Raster, type RecompareRun, type RunOutcome,
  type Switch, type ViewBand, type ViewParagraph, type ViewRow, type ViewTable, type ViewTableRow, type WordPart,
} from '@diffdoc/engine';
import { formatSize } from './comparer.ts';
import { PictureViewer, type PictureBox, type PictureMode, type PictureSource } from './PictureView.tsx';
import { canvasRatioMove } from './pictureGeometry.ts';
import { ArrowLeftIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, ColumnsIcon, FadeIcon, FileIcon, FlickerIcon, InfoIcon, OverlayIcon, PagesIcon, RedlineIcon, ShieldIcon, SliderIcon, SearchIcon, SourceIcon, TableIcon, TextIcon } from './icons.tsx';
import { TextView } from './TextView.tsx';
import { PagePicker } from './PagePicker.tsx';
import { cardPage, changesPerRow, firstChangedRow, isPageOnly, rowBoxes, rowOf, usePageDrawing } from './pdfPages.ts';
import { SVG_AREA_ID, svgAreaBoxes, svgRowId, svgRowOf, useSvgPicture } from './svgViews.ts';
import { SvgSourceView } from './SvgSourceView.tsx';
import { Highlight, SearchQuery, Words, spacingOnly } from './words.tsx';
import { LONG_LINE_CHARS, changePlaces, hasLongLine, shortText, shortWords } from './shortLine.ts';
import { WindowedRows, rowsWithText } from './window.tsx';
import { CodeContext, type CodeLanguages, type Highlighter } from './codeContext.ts';
import { coloursAllowed } from './codeSize.ts';
import { CodeLine } from './codeTokens.tsx';
import { grammarOf } from './codeLanguages.ts';
import { plainFlag } from './codePlain.ts';
import { cardMatches, fileTexts, placesIn } from './search.ts';
import { SYMBOL, amount, detailLine, groupWords, markersOf, unsureLine, whereLine } from './cardText.ts';
import { listOrder, listRows } from './listRows.ts';
import { ExportMenu, type ExportChoice } from './ExportMenu.tsx';
import { exportModel, holdsGps, zoneOffsetOf, type ExportInput } from './export/model.ts';
import { jsonBlob } from './export/json.ts';
import { renderHtml } from './export/html.ts';
import { htmlViews } from './export/htmlViews.ts';
import { pngBlob } from './export/png.ts';
import { pngViews } from './export/pngViews.ts';
import { PdfMaker, drawPdfReport } from './export/pdf.ts';
import { buildReport } from './export/pdfReport.ts';
import { pdfViews } from './export/pdfViews.ts';
import { exportFileName, saveFile } from './export/save.ts';
import type { ExportRun } from './export/run.ts';
import { pictureBoxes } from './pictureBoxes.ts';

/**
 * A result on screen. `pending`: a PDF's result so far, while its pages are still drawn and compared as pictures
 * (Stage 6 Part E, decision 145); the whole result replaces it.
 */
export type Shown = Extract<RunOutcome, { kind: 'result' }> & { readonly pending?: PicturesProgress };

/** The two files as pictures, from blob URLs of the user's own files (Part F1). Made by the page's owner, which also releases them (PRV-6). */
export interface PictureSources { readonly old: PictureSource; readonly new: PictureSource }

/** `pages`: a PDF page's Side by Side picture view (Stage 6 Part F); `side` there is the text's Side by Side. */
type Tab = 'redline' | 'text' | 'raw' | 'pages' | 'source' | PictureMode;
type TabEntry = { id: Tab; name: string; icon: ReactNode };
const SIDE_TAB: TabEntry = { id: 'side', name: 'Side by Side', icon: <ColumnsIcon /> };
/**
 * A document: Side by Side, Redline, Text View (VIEW-3, Stage 8 Part F, SPEC decision 176) and Raw Changes
 * (VIEW-4, Stage 8 Part E3, SPEC decision 175). The text tabs stay together.
 */
const DOCUMENT_TABS: TabEntry[] = [SIDE_TAB, { id: 'redline', name: 'Redline', icon: <RedlineIcon /> },
  { id: 'text', name: 'Text View', icon: <TextIcon /> }, { id: 'raw', name: 'Raw Changes', icon: <TableIcon /> }];
/** A picture (VIEW-5 to VIEW-9): no Redline, which is a one-column text view (VIEW-14). */
const PICTURE_TABS: TabEntry[] = [SIDE_TAB, { id: 'overlay', name: 'Overlay', icon: <OverlayIcon /> },
  { id: 'slider', name: 'Slider', icon: <SliderIcon /> },
  { id: 'fade', name: 'Fade', icon: <FadeIcon /> },
  { id: 'flicker', name: 'Flicker', icon: <FlickerIcon /> }];
/**
 * A PDF (VIEW-13, SPEC decision 148): one row, as the mockup sets Overlay beside the text tabs. The text views first,
 * then the five picture views of one page; Pages is the two pages side by side.
 */
const PDF_TABS: TabEntry[] = [...DOCUMENT_TABS, { id: 'pages', name: 'Pages', icon: <PagesIcon /> }, ...PICTURE_TABS.slice(1)];
/**
 * An SVG (VIEW-11, SPEC decision 154): the source view first, because the count comes from the source comparison
 * (SPEC 3.9), then the five picture views of the two files drawn as pictures.
 */
const SVG_TABS: TabEntry[] = [{ id: 'source', name: 'Source', icon: <SourceIcon /> }, ...PICTURE_TABS];
const PAGE_TABS: ReadonlySet<Tab> = new Set(['pages', 'overlay', 'slider', 'fade', 'flicker']);
/** The picture of a page that is the same in every view: the two pages drawn at one scale, top left on top left. */
const NO_MOVE = { a: 1, b: 0, tx: 0, ty: 0 } as const;

// The wording of a card (symbol, detail line, markers, the "Unsure" line) is in cardText.ts, which
// the exports use too (Stage 9 Part B), so the screen and the exports word a card the same way.
export { amount } from './cardText.ts';

/** The selected card's amount after "Change 1 of 3" (decision 128(b)): a whole-file card has no box to show it on. */
const stepAmount = (card: ChangeCard | undefined) => {
  const a = card && amount(card);
  return a ? `: ${card.label}, ${a}` : '';
};

/** The id of the element a card jumps to: the old file for a removal, the new file otherwise. Word views say it themselves. */
function targetId(card: ChangeCard, index: number, shown: Shown): string | undefined {
  if (shown.view && 'kind' in shown.view) return shown.view.targets[index];
  // An SVG: the row of the source view the card is about (VIEW-11, decision 154).
  if (shown.svgSource) {
    const row = svgRowOf(shown.svgSource, index);
    return row === undefined ? undefined : svgRowId(row);
  }
  if (card.location.kind !== 'line') return undefined;
  return `${card.type === 'Removed' ? 'old' : 'new'}-${card.location.line}`;
}

type Row = ViewRow | ViewTable | ViewBand;

type AreaCard = Extract<ChangeCard, { label: 'Area added' | 'Area removed' | 'Area changed' }>;
export const isArea = (card: ChangeCard): card is AreaCard =>
  card.label === 'Area added' || card.label === 'Area removed' || card.label === 'Area changed';

/** One crop (IMG-4), drawn into a canvas: no URL, so nothing the page's security policy must allow. */
function Crop({ raster, label }: { raster: Raster; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (!context) return;
    context.putImageData(new ImageData(new Uint8ClampedArray(raster.data), raster.width, raster.height), 0, 0);
  }, [raster]);
  return <canvas ref={canvas} className="crop" width={raster.width} height={raster.height} role="img" aria-label={label} />;
}

/** SPEC 3.8: each area shows a small crop from the old and the new picture in the change list. */
function Crops({ card }: { card: AreaCard }) {
  const area = card.location.area;
  return (
    <span className="change__crops">
      <span className="crop__side"><Crop raster={card.detail.crops.old} label={`Area ${area}, old picture`} /><span className="crop__name">Old</span></span>
      <span className="crop__side"><Crop raster={card.detail.crops.new} label={`Area ${area}, new picture`} /><span className="crop__name">New</span></span>
    </span>
  );
}

/** Notices that say what is not compared (decisions 64 and 83): shown as quiet information, apart from the other messages. */
const INFO_NOTICES: ReadonlySet<string> = new Set([
  MESSAGES.wordNotesNotCompared,
]);

/**
 * The markers of a card (SPEC 3.10), as words: "Read from a scan" and "Unsure". Never colour alone
 * (UI-5). A card marked "Unsure" says why, in one short line.
 */
function Markers({ markers }: { markers: readonly Marker[] }) {
  if (!markers.length) return null;
  return (
    <span className="markers">
      {markers.map((marker) => <span key={marker} className="marker">{marker}</span>)}
    </span>
  );
}


/**
 * The progress line while a PDF's pages are drawn and compared as pictures (Stage 6 Part E, decision 145): the cards
 * so far are shown, and the image and Page layout changed cards join when this is done.
 *
 * The live region moves in steps of about a tenth of the work (Stage 11 Part F, decision 201): a line that
 * changed on every tick would interrupt what is being read. The exact count is on the screen.
 */
function PicturesPending({ progress }: { progress: PicturesProgress }) {
  const percent = progress.pairs ? Math.round((100 * progress.done) / progress.pairs) : 0;
  const step = Math.max(1, Math.round(progress.pairs / 10));
  const said = Math.floor(progress.done / step) * step;
  return (
    <div className="pending">
      <span id="pending-label" className="pending__label">{MESSAGES.checkingPictures(progress.done, progress.pairs)}</span>
      <span className="visually-hidden" role="status">{MESSAGES.checkingPictures(said, progress.pairs)}</span>
      <div className="progress__track" role="progressbar" aria-labelledby="pending-label" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div className="progress__fill" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** The same card in a new list: what a selection follows when a PDF's whole result replaces its result so far. */
const sameCard = (a: ChangeCard, b: ChangeCard) => JSON.stringify(a) === JSON.stringify(b);

const lineName = (line: number) => formatLocation({ kind: 'line', line });

/** The slider's position, 0 (low) to 100 (high sensitivity), and the cut-off it stands for (IMG-7): a higher position ignores less. */
const cutoffAt = (position: number) => SENSITIVITY_MAX - ((SENSITIVITY_MAX - SENSITIVITY_MIN) * position) / 100;
const DEFAULT_POSITION = Math.round((100 * (SENSITIVITY_MAX - SENSITIVITY)) / (SENSITIVITY_MAX - SENSITIVITY_MIN));

/**
 * IMG-7: the image sensitivity slider, above the change list. Moving it asks the worker to group the
 * changed pixels again at the new cut-off; nothing is decoded or compared again.
 */
function SensitivitySlider({ position, onChange }: { position: number; onChange: (position: number) => void }) {
  const percent = Math.round(cutoffAt(position) * 100);
  return (
    <div className="sensitivity">
      <label htmlFor="sensitivity" className="sensitivity__title">Sensitivity</label>
      <input id="sensitivity" type="range" min={0} max={100} step={1} value={position}
        aria-valuetext={`Ignoring colour differences under ${percent}%`} onChange={(e) => onChange(Number(e.target.value))} />
      <span className="sensitivity__ends" aria-hidden="true"><span>Low</span><span>High</span></span>
      <span className="sensitivity__note">Ignores colour differences under {percent}%</span>
    </div>
  );
}

function Summary({ changes }: { changes: readonly ChangeCard[] }) {
  // RES-1 wording comes from the engine; the parts are only coloured, never reworded.
  const [total, ...counts] = summaryLine(summarize(changes)).split(' · ');
  const tones = ['added', 'removed', 'modified'];
  return (
    <p className="summary">
      <span>{total}</span>
      {counts.map((part, k) => (
        <span key={tones[k]}>{' · '}<span className={`count count--${tones[k]}`}><span className="dot" aria-hidden="true" />{part}</span></span>
      ))}
    </p>
  );
}

/**
 * The switches of each format (Stage 8 Part D, plan decision 5): only the ones that make sense for
 * it. A PDF has no formatting switch: it never reports Formatting changed (decision 74), so the
 * switch would always hide nothing. An SVG has no spacing switch: its reader already makes the runs
 * of whitespace in a text one space, so the switch would always hide nothing (decision 172 (f)). An
 * SVG's switches act only on its Text changed cards (its picture areas are never counted).
 *
 * The code family (Stage 12 Part D): the same three switches as a .txt result, and no
 * formatting switch (the line reader never reports Formatting changed; the owner's answer of
 * 2026-11-26, question 12.10).
 */
const IGNORE_SWITCHES: Partial<Record<FileFormat, readonly Switch[]>> = {
  txt: ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation'],
  md: ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation', 'ignoreFormatting'],
  docx: ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation', 'ignoreFormatting'],
  // Stage 13 Part F: ODT, RTF and DOC are read into the Word reader's own shared language, so they
  // have the Word row: the same four switches, formatting included.
  odt: ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation', 'ignoreFormatting'],
  rtf: ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation', 'ignoreFormatting'],
  doc: ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation', 'ignoreFormatting'],
  pdf: ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation'],
  svg: ['ignoreCapitals', 'ignorePunctuation'],
  code: ['ignoreSpacing', 'ignoreCapitals', 'ignorePunctuation'],
};

/** Two sets of switches are the same when they hold the same switches. */
const sameSwitches = (a: readonly Switch[], b: readonly Switch[]) =>
  a.length === b.length && a.every((s) => b.includes(s));

/**
 * The Ignore row (Stage 8 Part D, plan decision 12): under "Changes", above the list. Every switch
 * is a real checkbox, so Tab reaches it and Space turns it. A switch that is on stays visibly on and
 * says what it hid, and "Show them" turns that switch off again (SPEC decision 170). The counts are
 * the engine's; the screen never counts.
 */
function IgnoreRow({ names, on, hidden, onToggle, disabled }: {
  names: readonly Switch[]; on: readonly Switch[]; hidden: HiddenCounts; onToggle: (name: Switch) => void;
  disabled?: boolean | undefined;
}) {
  return (
    <fieldset className="ignore" disabled={disabled}>
      <legend className="ignore__legend">Ignore</legend>
      <div className="ignore__switches">
        {names.map((name) => (
          <label key={name} className="ignore__switch">
            <input type="checkbox" checked={on.includes(name)} onChange={() => onToggle(name)} />
            <span>{MESSAGES.switchName[name]}</span>
          </label>
        ))}
      </div>
      {on.filter((name) => hidden[name] !== undefined).map((name) => {
        const count = hidden[name]!;
        const label = MESSAGES.switchName[name];
        return (
          <p key={name} className="ignore__hidden">
            {count > 0
              ? <>{MESSAGES.hiddenChanges(count, label)}{' · '}<button type="button" className="ignore__show" onClick={() => onToggle(name)}>Show them</button></>
              : MESSAGES.switchHidesNothing(label)}
          </p>
        );
      })}
    </fieldset>
  );
}

/**
 * The Ignore row and, while the files are compared again, the progress line above it (Stage 8 Part
 * D2, SPEC decision 172). The line names what was asked for, so a click on a switch is never
 * silent, and it says that the result on screen is not the new one yet. It is outside the fieldset,
 * so the Cancel button in it is never disabled with the switches.
 */
function IgnoreBlock({ names, on, hidden, onToggle, disabled, asking, onCancel }: {
  names: readonly Switch[]; on: readonly Switch[]; hidden: HiddenCounts; onToggle: (name: Switch) => void;
  disabled?: boolean | undefined; asking?: readonly string[] | undefined; onCancel?: (() => void) | undefined;
}) {
  return (
    <>
      {asking && (
        <div className="ignore__pending" role="status">
          <p className="ignore__pending__line">
            {MESSAGES.comparingAgain(asking)}{' · '}
            <button type="button" className="ignore__show" onClick={() => onCancel?.()}>Cancel</button>
          </p>
          <p className="ignore__pending__note">{MESSAGES.resultNotUpdated}</p>
        </div>
      )}
      <IgnoreRow names={names} on={on} hidden={hidden} onToggle={onToggle} disabled={disabled} />
    </>
  );
}

type ChangeType = ChangeCard['type'];
const CHANGE_TYPES: readonly ChangeType[] = ['Added', 'Removed', 'Modified'];

/** The filters that are turned off (Stage 8 Part E1, plan decision 4): none at the start of every comparison. */
export interface Filters { readonly types: readonly ChangeType[]; readonly contents: readonly ContentType[] }
const ALL_ON: Filters = { types: [], contents: [] };

/** Whether a card passes the filters. */
const passes = (filters: Filters) => (card: ChangeCard) =>
  !filters.types.includes(card.type) && !filters.contents.includes(card.contentType);

/**
 * The nearest of the shown changes to `index` (Stage 8 Part E1, decision 173): a filter hid the
 * current change, so the current change moves to the shown one closest to it in the list, the
 * later one when two are as close. Undefined when nothing is shown.
 */
export function nearestShown(visible: readonly number[], index: number): number | undefined {
  let best: number | undefined;
  for (const k of visible) {
    if (best === undefined || Math.abs(k - index) < Math.abs(best - index)
      || (Math.abs(k - index) === Math.abs(best - index) && k > best)) best = k;
  }
  return best;
}

/**
 * The filters (Stage 8 Part E1, plan decision 4, SPEC decision 173): three toggles for the change
 * types and a Content menu of checkboxes, one for each content type this result has, with its
 * count. Each toggle is a real button (Tab reaches it, Space and Enter turn it); each content entry
 * is a real checkbox, which Enter turns as well as Space. While any filter is on, the line under
 * them says how many changes the list shows, and "Show all" turns every filter back on. The summary
 * at the top never follows a filter.
 */
function FilterBlock({ filters, contents, shown, total, filterOn, onType, onContent, onShowAll }: {
  filters: Filters; contents: readonly { type: ContentType; count: number }[]; shown: number; total: number; filterOn: boolean;
  onType: (type: ChangeType) => void; onContent: (type: ContentType) => void; onShowAll: () => void;
}) {
  return (
    <div className="filters">
      <div className="filters__types" role="group" aria-label="Change types">
        {CHANGE_TYPES.map((type) => {
          const on = !filters.types.includes(type);
          return (
            <button key={type} type="button" aria-pressed={on} className={`filter filter--${type.toLowerCase()}${on ? ' filter--on' : ''}`}
              onClick={() => onType(type)}>
              <span className="filter__symbol" aria-hidden="true">{SYMBOL[type]}</span> <span className="filter__name">{type}</span>
            </button>
          );
        })}
        <details className="filters__content">
          <summary>{MESSAGES.contentFilter}</summary>
          <fieldset className="filters__menu">
            <legend className="visually-hidden">{MESSAGES.contentFilter}</legend>
            {contents.map(({ type, count }) => (
              <label key={type} className="filters__check">
                <input type="checkbox" checked={!filters.contents.includes(type)} onChange={() => onContent(type)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onContent(type); } }} />
                <span>{MESSAGES.contentCount(type, count)}</span>
              </label>
            ))}
          </fieldset>
        </details>
      </div>
      {filterOn && (
        <p className="filters__showing" role="status">
          {MESSAGES.showingChanges(shown, total)}{' · '}
          <button type="button" className="ignore__show" onClick={onShowAll}>{MESSAGES.showAll}</button>
        </p>
      )}
    </div>
  );
}

/**
 * A paragraph's line number. In redline, a paragraph only the old file has says so in words. A Word
 * paragraph shows its page ("p. 4") instead, or nothing when the page is not known (decision 44).
 */
function LineNumber({ p, old = false }: { p: ViewParagraph; old?: boolean }) {
  const word = p.id !== undefined;
  const number = word ? (p.page !== undefined ? `p. ${p.page}` : '') : String(p.line);
  if (old) return <span className="para__line para__line--old" aria-hidden="true">{word ? `old ${number}`.trim() : `old line ${number}`}</span>;
  return <span className="para__line" aria-hidden="true">{number}</span>;
}

const elementId = (p: ViewParagraph, side: 'old' | 'new') => p.id ?? `${side}-${p.line}`;
/** A move's other place: "Line 12" for text, the card's own location wording for Word. */
const otherPlace = (p: ViewParagraph) => p.otherPlace ?? lineName(p.otherLine ?? 0);

/**
 * The texts of the paragraphs the views draw (12.44): a line that was added, removed or left
 * unchanged is cut as well as a changed one, so it needs the quiet line that says a line is drawn
 * shorter. A table's cells are not cut (they are drawn as they are), so they are not here.
 */
function drawnLines(rows: readonly Row[] | undefined): string[] {
  const out: string[] = [];
  for (const row of rows ?? []) {
    if (row.kind === 'band') {
      for (const p of [row.old, row.new]) if (p) out.push(p.text);
    } else if (row.kind !== 'table') {
      if (row.kind !== 'new') out.push(row.old.text);
      if (row.kind !== 'old') out.push(row.new.text);
    }
  }
  return out;
}

/**
 * The paragraph as it is drawn: a very long line is drawn shorter, around its change (Stage 12
 * Part J, round 3, the owner's answer 12.32).
 */
function shortened(p: ViewParagraph, side: 'old' | 'new'): ViewParagraph {
  // The common case: the line is short, and nothing is cut.
  if (p.text.length <= LONG_LINE_CHARS) return p;
  const places = changePlaces(p.words);
  const text = shortText(p.text, side === 'old' ? places.removed : places.added, p.words);
  const words = p.words ? shortWords(p.words) : undefined;
  if (!text.cut && !words?.cut) return p;
  return words?.words ? { ...p, text: text.text, words: words.words } : { ...p, text: text.text };
}

function Paragraph({ p: given, side, current, oldLine = false, markers = [] }: {
  p: ViewParagraph; side: 'old' | 'new'; current: number | undefined; oldLine?: boolean; markers?: readonly Marker[];
}) {
  const p = shortened(given, side);
  // Stage 12 Part E2: a code pair is drawn with the syntax colours, inside the views that already
  // exist (no new tab). The colours are class names (apps/web/src/styles.css), and the change marks
  // are the site's own (.del and .ins).
  const code = useContext(CodeContext);
  const grammar = side === 'old' ? code.old : code.new;
  // A picture's placeholder is not text of the file, so the search never marks it.
  const plain: ReactNode = p.picture ? p.text
    : grammar ? <CodeLine text={p.text} grammar={grammar} tokens={code.tokens} />
      : <Highlight text={p.text} />;
  let body: ReactNode = plain;
  let tag: string | undefined;
  switch (p.mark) {
    case 'removed': body = <del className="del">{plain}</del>; break;
    case 'added': body = <ins className="ins">{plain}</ins>; break;
    case 'changed':
      // A Word picture (decision 149) has no words: its old placeholder is struck through, its new one highlighted.
      body = p.picture ? (side === 'old' ? <del className="del">{p.text}</del> : <ins className="ins">{p.text}</ins>)
        : grammar ? <CodeLine text={p.text} grammar={grammar} words={p.words} side={side} tokens={code.tokens} />
          : <Words words={p.words ?? []} side={side} />;
      // Only the spacing changed: the line says so, as well as the signs of the spaces (decision 178).
      if (!p.picture && spacingOnly(p.words)) tag = MESSAGES.spacingChanged;
      break;
    case 'movedFrom':
      tag = `Moved to ${otherPlace(p)}`;
      body = <del className="del del--moved">{p.words ? (grammar ? <CodeLine text={p.text} grammar={grammar} words={p.words} side="old" tokens={code.tokens} /> : <Words words={p.words} side="old" />) : plain}</del>;
      break;
    case 'movedTo':
      tag = `Moved from ${otherPlace(p)}`;
      body = <ins className="ins ins--moved">{p.words ? (grammar ? <CodeLine text={p.text} grammar={grammar} words={p.words} side="new" tokens={code.tokens} /> : <Words words={p.words} side="new" />) : plain}</ins>;
      break;
    case 'same': break;
  }
  const isCurrent = current !== undefined && p.changes.includes(current);
  return (
    <div id={elementId(p, side)} className={`para${p.picture ? ' para--picture' : ''}${isCurrent ? ' para--current' : ''}`}>
      <LineNumber p={p} old={oldLine} />
      <div className="para__text">
        {tag && <span className="para__tag">{tag}</span>}
        <Markers markers={markers} />
        {body}
      </div>
    </div>
  );
}

/** Redline: a Text changed paragraph drawn once, with every word in place. */
function RedlineParagraph({ p: given, current, markers = [] }: { p: ViewParagraph; current: number | undefined; markers?: readonly Marker[] }) {
  const p = shortened(given, 'new');
  if (p.mark !== 'changed' || p.picture) return <Paragraph p={p} side="new" current={current} markers={markers} />;
  const isCurrent = current !== undefined && p.changes.includes(current);
  // Stage 12 Part E2: the unified view of a code line, with the syntax colours.
  const code = useContext(CodeContext);
  const body = code.new
    ? <CodeLine text={p.text} grammar={code.new} words={p.words} side="both" tokens={code.tokens} />
    : <Words words={p.words ?? []} side="both" />;
  return (
    <div id={elementId(p, 'new')} className={`para${isCurrent ? ' para--current' : ''}`}>
      <LineNumber p={p} />
      <div className="para__text">
        {spacingOnly(p.words) && <span className="para__tag">{MESSAGES.spacingChanged}</span>}
        <Markers markers={markers} />
        {body}
      </div>
    </div>
  );
}

/** One table row as a grid of cells. `side` picks the words a changed cell shows. */
function TableRowCells({ r, side, current, oldRow = false }: {
  r: ViewTableRow; side: 'old' | 'new' | 'both'; current: number | undefined; oldRow?: boolean;
}) {
  const isCurrent = current !== undefined && r.changes.includes(current);
  const whole = (text: string) => (r.mark === 'removed' || r.mark === 'movedFrom' ? <del className={`del${r.mark === 'movedFrom' ? ' del--moved' : ''}`}><Highlight text={text} /></del>
    : r.mark === 'added' || r.mark === 'movedTo' ? <ins className={`ins${r.mark === 'movedTo' ? ' ins--moved' : ''}`}><Highlight text={text} /></ins> : <Highlight text={text} />);
  const tag = r.mark === 'movedFrom' ? `Moved to row ${r.otherNumber}` : r.mark === 'movedTo' ? `Moved from row ${r.otherNumber}`
    : rowSpacingOnly(r) ? MESSAGES.spacingChanged : undefined;
  return (
    <div id={r.id} className={`trow${isCurrent ? ' para--current' : ''}${oldRow ? ' trow--old' : ''}`}>
      <span className="para__line" aria-hidden="true">{oldRow ? `old row ${r.number}` : `row ${r.number}`}</span>
      <div className="trow__cells" style={{ gridTemplateColumns: `repeat(${Math.max(1, r.cells.length)}, minmax(0, 1fr))` }}>
        {tag && <span className="para__tag trow__tag">{tag}</span>}
        {r.cells.map((c, k) => (
          <div key={k} className="tcell">{c.words ? <Words words={c.words} side={side} /> : whole(c.text)}</div>
        ))}
      </div>
    </div>
  );
}

/** A table row whose only change is spacing (decision 178): at least one changed cell, and every changed cell only spacing. */
export const rowSpacingOnly = (r: ViewTableRow) => r.cells.some((c) => c.words?.some((w) => w.op !== 'same'))
  && r.cells.every((c) => !c.words?.some((w) => w.op !== 'same') || spacingOnly(c.words));

const tableName = (t: ViewTable, side: 'old' | 'new') => {
  const number = side === 'old' ? t.oldNumber : t.newNumber;
  return `Table ${number ?? ''}${t.page !== undefined ? ` · p. ${t.page}` : ''}`;
};

/** A band's text: its words, which the search marks, and its pictures' placeholders, which it never marks. */
function BandText({ text }: { text: string }) {
  return <>{text.split('\n').map((line, k) => <span key={k}>{k > 0 && '\n'}{/^Picture(?: \([^)]*\))?(?: · \d+ × \d+ pt)?$/.test(line) ? line : <Highlight text={line} />}</span>)}</>;
}

/** A header or footer band: its location wording, then its text. */
function Band({ b, side, current }: { b: ViewBand; side: 'old' | 'new'; current: number | undefined }) {
  const p = side === 'old' ? b.old : b.new;
  if (!p) return null;
  const isCurrent = current !== undefined && p.changes.includes(current);
  const text = <BandText text={p.text} />;
  const body = p.mark === 'removed' ? <del className="del">{text}</del> : p.mark === 'added' ? <ins className="ins">{text}</ins>
    : p.mark === 'changed' ? <Words words={p.words ?? []} side={side} /> : text;
  return (
    <div id={side === 'new' || !b.new ? p.id : undefined} className={`band band--${b.band}${isCurrent ? ' para--current' : ''}`}>
      <span className="band__label">{b.label}</span>
      {p.mark === 'changed' && spacingOnly(p.words) && <span className="para__tag">{MESSAGES.spacingChanged}</span>}
      <div className="band__text">{body}</div>
    </div>
  );
}

/**
 * Whether a row of the views holds the change `current` (Stage 8 Part G): a step through a long file
 * then draws again only the rows it leaves and the rows it reaches, not every row.
 */
function touches(row: Row, current: number | undefined): boolean {
  if (current === undefined) return false;
  if (row.kind === 'band') return !!(row.old?.changes.includes(current) || row.new?.changes.includes(current));
  if (row.kind === 'table') {
    return row.changes.includes(current)
      || row.rows.some((r) => (r.kind !== 'new' && r.old.changes.includes(current)) || (r.kind !== 'old' && r.new.changes.includes(current)));
  }
  return (row.kind !== 'new' && row.old.changes.includes(current)) || (row.kind !== 'old' && row.new.changes.includes(current));
}

/**
 * The rows that are drawn whatever the screen shows (Stage 12 Part J, round 3, 12.30): the row
 * of the current change, so the jump to a change still works, and the rows that hold the search
 * text, so the search's places stay on the screen.
 */
function pinnedRows(rows: readonly Row[], current: number | undefined, query: string): number[] {
  const out: number[] = [];
  for (let k = 0; k < rows.length; k++) if (touches(rows[k]!, current)) out.push(k);
  const texts = rows.map((row) => {
    if (row.kind === 'band') return `${row.old?.text ?? ''}\n${row.new?.text ?? ''}`;
    if (row.kind === 'table') {
      return row.rows.map((r) => `${r.kind !== 'new' ? r.old.cells.map((c) => c.text).join(' ') : ''} ${r.kind !== 'old' ? r.new.cells.map((c) => c.text).join(' ') : ''}`).join('\n');
    }
    return `${row.kind !== 'new' ? row.old.text : ''}\n${row.kind !== 'old' ? row.new.text : ''}`;
  });
  for (const k of rowsWithText(texts, query)) if (!out.includes(k)) out.push(k);
  return out;
}

/** One row of Side by Side; drawn again only when the row or its current change changes. */
const SbsRow = memo(function SbsRow({ row, current, changes }: { row: Row; current: number | undefined; changes: readonly ChangeCard[] }) {
  if (row.kind === 'band') {
    return (
      <div className="sbs__row">
        <div className="sbs__cell"><Band b={row} side="old" current={current} /></div>
        <div className="sbs__cell"><Band b={row} side="new" current={current} /></div>
      </div>
    );
  }
  if (row.kind === 'table') {
    return (
      <>
        <div id={row.id} className="sbs__row">
          <div className="sbs__cell">{row.mark !== 'added' && <p className="tbl__name">{tableName(row, 'old')}</p>}</div>
          <div className="sbs__cell">{row.mark !== 'removed' && <p className="tbl__name">{tableName(row, 'new')}</p>}</div>
        </div>
        {row.rows.map((r, j) => (
          <div key={j} className="sbs__row">
            <div className="sbs__cell">{r.kind === 'new' ? null : <TableRowCells r={r.old} side="old" current={current} />}</div>
            <div className="sbs__cell">{r.kind === 'old' ? null : <TableRowCells r={r.new} side="new" current={current} />}</div>
          </div>
        ))}
      </>
    );
  }
  return (
    <div className="sbs__row">
      <div className="sbs__cell">{row.kind === 'new' ? null : <Paragraph p={row.old} side="old" current={current} markers={markersOf(changes, row.old.changes)} />}</div>
      <div className="sbs__cell">{row.kind === 'old' ? null : <Paragraph p={row.new} side="new" current={current} markers={markersOf(changes, row.new.changes)} />}</div>
    </div>
  );
});

const rowKey = (row: Row, k: number) => (row.kind === 'band' ? `band-${k}` : row.kind === 'table' ? `table-${k}`
  : `${row.kind === 'new' ? '' : elementId(row.old, 'old')}-${row.kind === 'old' ? '' : elementId(row.new, 'new')}`);

function SideBySide({ rows, current, shown }: { rows: readonly Row[]; current: number | undefined; shown: Shown }) {
  const { old: o, new: n } = shown.fileDetails;
  const query = useContext(SearchQuery);
  return (
    // VIEW-1: one row per change, so the two sides always scroll together.
    <div className="sbs">
      <div className="sbs__row sbs__heads">
        <div className="pane-head">
          <span className="badge badge--red"><FileIcon /></span>
          <div><p className="pane-head__title pane-head__title--old">Old Version</p><p className="pane-head__file">{o.name} • {formatSize(o.sizeBytes)}</p></div>
        </div>
        <div className="pane-head">
          <span className="badge badge--green"><FileIcon /></span>
          <div><p className="pane-head__title pane-head__title--new">New Version</p><p className="pane-head__file">{n.name} • {formatSize(n.sizeBytes)}</p></div>
        </div>
      </div>
      <WindowedRows count={rows.length} pinned={pinnedRows(rows, current, query)} rowSelector=".sbs__row">
        {(start, end) => rows.slice(start, end).map((row, k) => <SbsRow key={rowKey(row, start + k)} row={row} current={touches(row, current) ? current : undefined} changes={shown.changes} />)}
      </WindowedRows>
    </div>
  );
}

function RedlineBand({ b, current }: { b: ViewBand; current: number | undefined }) {
  const p = b.new ?? b.old!;
  const isCurrent = current !== undefined && p.changes.includes(current);
  const text = <BandText text={p.text} />;
  const body = p.mark === 'removed' ? <del className="del">{text}</del> : p.mark === 'added' ? <ins className="ins">{text}</ins>
    : p.mark === 'changed' ? <Words words={p.words ?? []} side="both" /> : text;
  return (
    <div id={p.id} className={`band band--${b.band}${!b.new ? ' band--old' : ''}${isCurrent ? ' para--current' : ''}`}>
      <span className="band__label">{b.label}</span>
      {p.mark === 'changed' && spacingOnly(p.words) && <span className="para__tag">{MESSAGES.spacingChanged}</span>}
      <div className="band__text">{body}</div>
    </div>
  );
}

/** One row of Redline; drawn again only when the row or its current change changes. */
const RedlineRow = memo(function RedlineRow({ row, current, changes }: { row: Row; current: number | undefined; changes: readonly ChangeCard[] }) {
  if (row.kind === 'band') return <RedlineBand b={row} current={current} />;
  if (row.kind === 'table') {
    return (
      <div id={row.id} className="tbl">
        <p className="tbl__name">{tableName(row, row.mark === 'removed' ? 'old' : 'new')}</p>
        {row.rows.map((r, j) => (r.kind === 'old'
          ? <TableRowCells key={j} r={r.old} side="old" current={current} oldRow />
          : <TableRowCells key={j} r={r.new} side="both" current={current} />))}
      </div>
    );
  }
  return row.kind === 'old'
    ? <Paragraph p={row.old} side="old" current={current} oldLine markers={markersOf(changes, row.old.changes)} />
    : row.kind === 'pair' && row.new.picture && row.new.mark === 'changed'
      // A changed Word picture: the old placeholder struck through, then the new one (decision 149).
      ? <div><Paragraph p={row.old} side="old" current={current} oldLine /><Paragraph p={row.new} side="new" current={current} /></div>
      : <RedlineParagraph p={row.new} current={current} markers={markersOf(changes, row.new.changes)} />;
});

function Redline({ rows, current, changes }: { rows: readonly Row[]; current: number | undefined; changes: readonly ChangeCard[] }) {
  const query = useContext(SearchQuery);
  // VIEW-2: one column, in row order. An edit shows once, with every word in place. Line numbers are
  // the new file's; a paragraph only the old file has is labelled "old line N". A table is one grid in
  // the new order, with a removed row in a dashed box marked "old row N".
  return (
    <div className="redline">
      {/* The rows of a window are the children of the window's own box (not of .redline), so they are
          found from that box; the two spacers are not rows (Stage 13 Part I2, 13.35: with ".redline > *"
          no row was found, the height of a row stayed the first guess, and the page's height changed
          with every new window). */}
      <WindowedRows count={rows.length} pinned={pinnedRows(rows, current, query)} rowSelector=":scope > :not(.window__space)">
        {(start, end) => rows.slice(start, end).map((row, k) => (
        <RedlineRow key={row.kind === 'band' ? `band-${start + k}` : row.kind === 'table' ? `table-${start + k}`
          : row.kind === 'old' ? `o${elementId(row.old, 'old')}` : row.kind === 'pair' && row.new.picture && row.new.mark === 'changed' ? `p${elementId(row.new, 'new')}` : `n${elementId(row.new, 'new')}`}
          row={row} current={touches(row, current) ? current : undefined} changes={changes} />
      ))}
      </WindowedRows>
    </div>
  );
}

/** A long file name may wrap after "_", "-" and "." first (display only; the text is unchanged). */
function breakableName(name: string): ReactNode {
  return name.split(/(?<=[_.-])/).map((part, i) => <span key={i}>{part}<wbr /></span>);
}

/**
 * SPEC 3.11, decision 84: the two files side by side. Quiet, like the notices;
 * never a change, never counted, never in the change list. Not shown for
 * byte-identical files, which have nothing to set side by side.
 */
function FileDetailsPanel({ shown }: { shown: Shown }) {
  if (shown.notices.includes(MESSAGES.identical)) return null;
  const rows = fileDetailRows(shown.fileDetails.old, shown.fileDetails.new);
  return (
    <section className="file-details" aria-labelledby="file-details-title">
      <h2 id="file-details-title">File details</h2>
      <table>
        <thead><tr><td /><th scope="col">Old</th><th scope="col">New</th></tr></thead>
        <tbody>
          {rows.map((r) => <tr key={r.label}><th scope="row">{r.label}</th><td>{r.label === 'File name' ? breakableName(r.old) : r.old}</td><td>{r.label === 'File name' ? breakableName(r.new) : r.new}</td></tr>)}
        </tbody>
      </table>
    </section>
  );
}

/** One card in the change list (RES-2). `index` is its place among all the changes, which Previous and Next count. */
/**
 * Drawn again only when its own card, place or current state changes (Stage 8 Part G): a step through a
 * long list then redraws two cards, not every card. `go` must be a stable function.
 */
const ChangeButton = memo(function ChangeButton({ card, index, isCurrent, go }: { card: ChangeCard; index: number; isCurrent: boolean; go: (index: number) => void }) {
  // A Metadata changed card names its field (decision 93), so the fields of a group can be told apart.
  const detail = detailLine(card);
  const reason = unsureLine(card.markers ?? []);
  return (
    <button type="button" className={`change${isCurrent ? ' change--current' : ''}`} data-change={index}
      aria-current={isCurrent ? 'true' : undefined} onClick={() => go(index)}>
      <span className={`symbol symbol--${card.type.toLowerCase()}`} aria-hidden="true">{SYMBOL[card.type]}</span>
      <span className="visually-hidden">{card.type}: </span>
      <span className="change__label">{card.label}</span>
      <span className="change__where">{whereLine(card)}</span>
      {card.markers?.length ? <span className="change__markers"><Markers markers={card.markers} /></span> : null}
      {reason ? <span className="change__reason">{reason}</span> : null}
      {detail && <span className="change__detail">{detail}</span>}
      {isArea(card) && <Crops card={card} />}
    </button>
  );
});

// The rows of the change list and their order live in listRows.ts, which the exports use too (Stage 9 Part B).
export { listRows, listOrder } from './listRows.ts';

/**
 * The grouped row: one button that opens and closes the list of the cards of its group. It opens by
 * itself when Previous or Next reaches one of them. A Metadata changed group names its fields (decision
 * 93); any other group names the first card's label and the number of cards.
 */
function ChangeGroup({ first, members, changes, current, go, options }: {
  first: number; members: readonly number[]; changes: readonly ChangeCard[]; current: number | undefined; go: (index: number) => void;
  /** The options the result on screen was compared with: the swap of a card is found with them, as the engine grouped it. */
  options: CompareOptions;
}) {
  const [open, setOpen] = useState(false);
  const inside = current !== undefined && members.includes(current);
  useEffect(() => { if (inside) setOpen(true); }, [inside, current]);
  const card = changes[first]!, id = `change-group-${first}`;
  /**
   * The row of a repeated swap (Stage 8 Part E2, plan decision 3, SPEC decision 174): "Text changed ·
   * 12 places", or each label its cards carry, in list order; the swap in words; the first place.
   * The words are cardText's, which the exports use too.
   */
  const { label, swap } = groupWords(changes, members, options);
  // The markers of every card in the group, so none is hidden inside a closed group (decision 174 (c)).
  const markers = markersOf(changes, members);
  // A click on the closed row of a swap opens it and jumps to its first place; on the open row it closes it.
  const onHead = () => {
    if (swap && !open) { setOpen(true); go(first); return; }
    setOpen((was) => !was);
  };
  return (
    <li className={`change-group${swap ? ' change-group--swap' : ''}`}>
      <button type="button" className={`change change-group__head${inside && !open ? ' change--current' : ''}`} aria-expanded={open} aria-controls={id} onClick={onHead}>
        <span className={`symbol symbol--${card.type.toLowerCase()}`} aria-hidden="true">{SYMBOL[card.type]}</span>
        <span className="visually-hidden">{card.type}: </span>
        <span className="change__label">{label}</span>
        <span className="change__where">{whereLine(card)}</span>
        {swap && <span className="change__detail change-group__swap">{swap}</span>}
        {markers.length > 0 && <span className="change__markers"><Markers markers={markers} /></span>}
        {unsureLine(markers) && <span className="change__reason">{unsureLine(markers)}</span>}
        <span className="change-group__toggle" aria-hidden="true">{open ? <ChevronUpIcon /> : <ChevronDownIcon />}</span>
      </button>
      <ol id={id} className="change-group__fields" hidden={!open}>
        {members.map((k) => (
          <li key={k}><ChangeButton card={changes[k]!} index={k} isCurrent={current === k} go={go} /></li>
        ))}
      </ol>
    </li>
  );
}


/** A value of the table: the full text, which wraps and is never cut, and a dash for none. */
function RawValue({ value, at, words }: { value: string | undefined; at?: number | undefined; words?: readonly WordPart[] | undefined }) {
  if (value === undefined || value === '') return <span className="raw__none" aria-label="none">—</span>;
  // A very long value is drawn shorter, around the change (Stage 12 Part J, round 3, 12.32; and round
  // 4, 12.42: a run with no boundary inside it is cut at the character, around the real change).
  const short = shortText(value, at, words);
  return <span title={short.text}>{short.text}</span>;
}

/**
 * Raw Changes (VIEW-4, Stage 8 Part E3, plan decision 1, SPEC decision 175): a plain table, one row per
 * change, in list order: symbol and type, label, location, content type, old value, new value, markers.
 * It shows exactly the changes the filters and the switches leave, and a group's cards as rows of their
 * own. A row click, or Enter on a row, jumps to its change and goes back to the view the user was on.
 * The table scrolls sideways inside its own box; the page never does.
 */
function RawChanges({ changes, order, current, onPick, empty }: {
  changes: readonly ChangeCard[]; order: readonly number[]; current: number | undefined; onPick: (index: number) => void;
  /** What the table says when it has no row: the line the change list shows. */
  empty: ReactNode;
}) {
  if (order.length === 0) return <div className="raw__empty changes__nothing" role="status">{empty}</div>;
  return (
    <div className="raw" role="region" aria-label="Raw Changes table" tabIndex={0}>
      <table className="raw__table">
        <caption className="visually-hidden">Raw Changes: one row per change, in list order. Choose a row to go to its change.</caption>
        <thead>
          <tr>
            {['Change', 'Label', 'Location', 'Content', 'Old value', 'New value', 'Markers'].map((h) => <th key={h} scope="col">{h}</th>)}
          </tr>
        </thead>
        <tbody>
          {order.map((k) => {
            const card = changes[k]!;
            return (
              <tr key={k} data-raw={k} tabIndex={0} className={`raw__row${current === k ? ' raw__row--current' : ''}`}
                aria-current={current === k ? 'true' : undefined} onClick={() => onPick(k)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onPick(k); } }}>
                <td className="raw__type">
                  <span className={`symbol symbol--${card.type.toLowerCase()}`} aria-hidden="true">{SYMBOL[card.type]}</span> {card.type}
                </td>
                <td>{card.label}</td>
                <td>{whereLine(card)}</td>
                <td>{card.contentType}</td>
                <td className="raw__value"><RawValue value={card.oldValue} at={card.detail && 'words' in card.detail ? changePlaces(card.detail.words).removed : undefined} words={card.detail && 'words' in card.detail ? card.detail.words : undefined} /></td>
                <td className="raw__value"><RawValue value={card.newValue} at={card.detail && 'words' in card.detail ? changePlaces(card.detail.words).added : undefined} words={card.detail && 'words' in card.detail ? card.detail.words : undefined} /></td>
                <td>{card.markers?.length ? card.markers.join(', ') : <RawValue value={undefined} />}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The search box (NAV-4, Stage 8 Part F, plan decision 9, SPEC decision 177): one labelled text box
 * above the change list. Enter and Shift+Enter go to the next and previous place in the text; Esc
 * clears it and leaves it (Stage 8 Part G, plan decision 10), so N and P work again at once. `/`
 * anywhere else puts the cursor in it. N, P and `/` never fire while the cursor is in it (the key
 * handler leaves every input alone).
 */
function SearchBox({ query, onChange, onStep, onClear, status, inputRef }: {
  query: string; onChange: (query: string) => void; onStep: (step: number) => void; onClear: () => void; status: string | undefined;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  /**
   * The live region says the result once the typing has stopped (Stage 11 Part F, decision 201): a
   * status that changed on every keypress would interrupt what is being read. The line on the screen
   * always has the current count.
   */
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!status) { setSaid(''); return; }
    const timer = setTimeout(() => setSaid(status), 700);
    return () => clearTimeout(timer);
  }, [status]);
  return (
    <div className="search" role="search">
      <label className="search__field">
        <span className="visually-hidden">{MESSAGES.searchLabel}</span>
        <SearchIcon />
        <input ref={inputRef} type="search" value={query} placeholder="Search" aria-describedby="search-status" aria-keyshortcuts="/"
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); onStep(e.shiftKey ? -1 : 1); }
            else if (e.key === 'Escape') { e.preventDefault(); onClear(); e.currentTarget.blur(); }
          }} />
      </label>
      <p id="search-status" className="search__status">{status ?? ''}</p>
      <span className="visually-hidden" role="status">{said}</span>
    </div>
  );
}

/**
 * `pictures`: the two files as pictures, for an image result (undefined for documents, and until the page
 * has made them).
 */
export function Result({ shown: given, comparison = 0, onBack, pictures, regroup, recompare, onCancel, pdfFiles }: {
  shown: Shown;
  /**
   * The comparison the result belongs to (Stage 9 Part F): it changes when a new comparison starts, and
   * not when a PDF's result is replaced by the whole one (its pages are drawn). The switches and the
   * slider belong to a comparison, not to a result object.
   */
  comparison?: number;
  onBack: () => void; pictures?: PictureSources | undefined;
  /** A PDF pair: the Files the user chose, from which the page views draw a page when it is shown (Part F). */
  pdfFiles?: { readonly old: File; readonly new: File } | undefined;
  /**
   * Images: the same result at another cut-off, from what the worker kept (IMG-7), and the number of
   * changes that cut-off hides (Stage 8 Part D2, decision 172). Undefined when stale or nothing is kept.
   */
  regroup?: ((sensitivity: number) => Promise<{ readonly result: Shown; readonly hidden: number } | undefined>) | undefined;
  /**
   * The comparison again from the files the worker kept (Stage 8 Part D, SPEC decision 170): what the
   * switches ask for. Nothing is read again, and the files are never read on the screen side.
   */
  recompare?: ((options: CompareOptions) => Promise<RecompareRun>) | undefined;
  /**
   * Cancel a comparison again (Stage 8 Part D2, decision 172): the worker stops waiting for it, the
   * files it kept stay, and the result on screen stays.
   */
  onCancel?: (() => void) | undefined;
}) {
  // What the slider last gave, for this comparison only.
  const [regrouped, setRegrouped] = useState<{ base: number; value: Shown; hidden: number } | undefined>(undefined);
  /**
   * The switches that are on, the result of the last comparison again and the hidden counts
   * (Stage 8 Part D). They belong to one comparison: a new comparison starts with every switch off again
   * (plan decision 5), so the state is dropped when the comparison changes.
   */
  const [switches, setSwitches] = useState<{
    base: number; on: readonly Switch[]; value?: Shown; hidden: HiddenCounts;
  }>({ base: comparison, on: [], hidden: {} });
  /**
   * A comparison again in flight (Stage 8 Part D2, decision 172): `want` is what was asked for. The
   * switches on screen stay as the result on screen until the new result comes.
   */
  const [asking, setAsking] = useState<{ base: number; want: readonly Switch[] } | undefined>(undefined);
  const mine = switches.base === comparison;
  const on = mine ? switches.on : [];
  const hidden = mine ? switches.hidden : {};
  const shown = (mine ? switches.value : undefined) ?? (regrouped?.base === comparison ? regrouped.value : given);
  const askedFor = asking?.base === comparison ? asking.want : undefined;
  /** Cancel the comparison again in flight: the worker stops waiting for it, and the files stay. */
  const cancelPending = () => {
    setAsking(undefined);
    onCancel?.();
  };
  const { changes } = shown;
  /** When the result on screen was made: the time of the comparison an export names (plan decision 14 (a)). */
  const comparedAt = useMemo(() => new Date(), [shown]);
  const [position, setPosition] = useState(DEFAULT_POSITION);
  const asked = useRef(0);
  const askedSwitches = useRef(0);
  const hasSlider = regroup !== undefined && (RASTER_FORMATS as readonly string[]).includes(given.fileDetails.old.format)
    && !given.notices.includes(MESSAGES.identical);
  const moveSlider = (next: number) => {
    setPosition(next);
    const ask = ++asked.current;
    void regroup?.(cutoffAt(next)).then((run) => {
      if (!run || ask !== asked.current) return;
      setRegrouped({ base: comparison, value: run.result, hidden: run.hidden });
      choose(undefined);
    });
  };
  /**
   * The slider's hidden line (Stage 8 Part D2, SPEC decision 172): below the default cut-off, the
   * changes the default found and this cut-off does not show. The count is the engine's (the worker
   * sends it with the regrouped result); the screen never counts. "Show them" puts the slider back
   * to the default, and the result of the default comparison is on screen again.
   */
  const hiddenAt = hasSlider && position < DEFAULT_POSITION && regrouped?.base === comparison ? regrouped.hidden : 0;
  const showThem = () => {
    setPosition(DEFAULT_POSITION);
    setRegrouped(undefined);
    choose(undefined);
  };
  /**
   * Whether something is hidden (Stage 8 Part D2, SPEC decision 172): a switch that hides changes,
   * or the image slider below the default cut-off. Then the engine's "No differences found." would
   * be false, and the screen says what is really the case instead.
   */
  const hiddenSomething = hiddenAt > 0 || on.some((name) => (hidden[name] ?? 0) > 0);
  /**
   * A switch turned on or off (Stage 8 Part D): the worker compares the same files again with the
   * options asked for (SPEC decision 170). Nothing is read again, and the result shown stays until the
   * new one comes. Only the latest answer is used: a newer switch leaves the older answer unused.
   *
   * The switches on screen are the result's own (Stage 8 Part D2, decision 172): they change only
   * when the new result comes, with the list, the summary and the hidden line. A click while a
   * comparison again runs adds to what is asked for; a click on the same switch again takes that
   * change back out of the request.
   */
  const toggle = (name: Switch) => {
    if (!recompare) return;
    const want = askedFor ?? on;
    // A click on a switch that is in the request takes that change back out of it; a click on any
    // other switch asks for the opposite of what the result on screen has. So a switch that is on
    // in the result is asked for off, and one that is off is asked for on.
    const next = (want.includes(name) || on.includes(name)) ? want.filter((s) => s !== name) : [...want, name];
    const ask = ++askedSwitches.current;
    if (sameSwitches(next, on)) {
      // Nothing is asked for any more: the same as Cancel. The result on screen stays, and so do the
      // files the worker kept, so the switches still work.
      setAsking(undefined);
      onCancel?.();
      return;
    }
    setAsking({ base: comparison, want: next });
    const options = Object.fromEntries(next.map((s) => [s, true])) as CompareOptions;
    void recompare(options).then((run) => {
      if (ask !== askedSwitches.current) return;
      setAsking(undefined);
      if (run.kind === 'recompared' && run.outcome.kind === 'result') {
        const value = run.outcome;
        setSwitches((was) => (was.base === comparison ? { ...was, on: next, value, hidden: run.hidden } : was));
      }
      // A comparison again that was cancelled, that failed or that was refused leaves the result on
      // screen alone, and the switches with it (decision 172).
    });
  };
  /**
   * The Ignore row: the format's own switches, and only when the files are not identical (there is
   * nothing to hide then) and the site can compare the same files again.
   */
  const switchNames = IGNORE_SWITCHES[given.fileDetails.old.format] ?? [];
  /**
   * What the request asks for, in words: the progress line names it (decision 172). The switches
   * are named in the order of the row, each one that differs from the result on screen.
   */
  const askedWhat = askedFor
    ? switchNames.filter((s) => askedFor.includes(s) !== on.includes(s))
      .map((s) => `${MESSAGES.switchName[s]} ${askedFor.includes(s) ? 'on' : 'off'}`)
    : undefined;
  const ignoreRow = switchNames.length > 0 && !given.notices.includes(MESSAGES.identical) && recompare
    ? <IgnoreBlock names={switchNames} on={on} hidden={hidden} onToggle={toggle} disabled={given.pending !== undefined}
      asking={askedWhat} onCancel={cancelPending} />
    : undefined;
  // Pictures only: documents keep the list as it was (Part F1, step 1).
  const isPicture = (RASTER_FORMATS as readonly string[]).includes(given.fileDetails.old.format);
  // An SVG (Stage 6 Part K2, decision 154): the source view and the five picture views of the two drawings.
  const isSvg = given.fileDetails.old.format === 'svg';
  // Stage 12 Part E2: a code pair (the line reader) is drawn in a monospace face with its line
  // numbers and, once the highlighter has loaded, with the syntax colours. The colours are in the
  // views that already exist (no new tab), and they never change a result.
  const isCode = given.fileDetails.old.format === 'code';
  /**
   * Stage 12 Part E4, the owner's answer of 2026-11-27, decision 12.15: the syntax colours are
   * drawn only when BOTH files of the pair are 100 KB or less. A bigger pair is drawn without
   * colours, and a quiet line above the view says so.
   */
  const coloursOn = isCode && coloursAllowed(shown.fileDetails.old.sizeBytes, shown.fileDetails.new.sizeBytes);
  /**
   * The highlighter, in a chunk of its own: it is fetched ONLY when a code result is on the
   * screen (the home page and every other result never fetch it). While it loads, the code is
   * drawn Plain; when it arrives, the colours appear and nothing else moves.
   *
   * It is not fetched at all when the pair is too big for the colours (decision 12.15), so a big
   * code pair never pays for the highlighter's work.
   */
  const [highlighter, setHighlighter] = useState<Highlighter | undefined>(undefined);
  useEffect(() => {
    if (!coloursOn || plainFlag()) return;
    let live = true;
    void import('./codeHighlight.ts').then((module) => { if (live) setHighlighter(module); });
    return () => { live = false; };
  }, [coloursOn]);
  /** The grammar of each side, from the file's own name: the ending first, the name second. */
  const codeLanguages = useMemo<CodeLanguages>(() => {
    if (!isCode) return {};
    const old = grammarOf(extensionOf(shown.fileDetails.old.name), shown.fileDetails.old.name);
    const neu = grammarOf(extensionOf(shown.fileDetails.new.name), shown.fileDetails.new.name);
    return {
      ...(old ? { old } : {}),
      ...(neu ? { new: neu } : {}),
      ...(highlighter ? { tokens: highlighter.tokensOf } : {}),
    };
  }, [isCode, highlighter, shown.fileDetails.old.name, shown.fileDetails.new.name]);
  const slider = hasSlider && <SensitivitySlider position={position} onChange={moveSlider} />;
  const isPdf = given.fileDetails.old.format === 'pdf' && given.pdfPages !== undefined && given.pdfPages.rows.length > 0;
  // A PDF with nothing changed shows no text views (RES-5), but still opens its pages, as a picture pair does (decision 126(a)).
  const pdfNothing = isPdf && shown.changes.length === 0;
  const tabs = isSvg ? SVG_TABS : isPicture ? PICTURE_TABS : pdfNothing ? PDF_TABS.slice(DOCUMENT_TABS.length) : isPdf ? PDF_TABS : DOCUMENT_TABS;
  // Stage 12 Part J, round 3, 12.32: is a line of this result too long to draw whole? (the same
  // rule the PNG export uses, 12.34). Round 5, 12.44: a line the views draw that was added, removed
  // or left unchanged is cut as well, so it needs the quiet line too.
  const longLine = useMemo(() => hasLongLine(changes, drawnLines(shown.view?.rows)), [changes, shown.view]);
  // An SVG opens on its source view: the count comes from the source comparison (SPEC 3.9).
  const [chosenTab, setTab] = useState<Tab>(isSvg ? 'source' : 'side');
  // A tab the row does not have (Side by Side of a PDF with nothing changed) is the row's first.
  const tab = tabs.some((t) => t.id === chosenTab) ? chosenTab : tabs[0]!.id;
  /**
   * The view the user was on before Raw Changes (Stage 8 Part E3, decision 175): a row of the table jumps
   * to its change and goes back to that view.
   */
  const lastView = useRef<Tab>(tab);
  if (tab !== 'raw') lastView.current = tab;
  // The page views (Part F): the page list, its changes, the page chosen (the first changed page until the user picks one).
  const pageTab = isPdf && PAGE_TABS.has(tab);
  const pageRowsList = shown.pdfPages?.rows ?? [];
  const counts = isPdf ? changesPerRow(shown) : [];
  const [chosenRow, setChosenRow] = useState<number | undefined>(undefined);
  const rowIndex = Math.min(pageRowsList.length - 1, Math.max(0, chosenRow ?? firstChangedRow(counts)));
  const pageRow = isPdf ? pageRowsList[rowIndex] : undefined;
  const drawing = usePageDrawing(shown, pdfFiles, pageRow, pageTab && !shown.pending);
  // An SVG pair: the two drawings, the areas they differ in, and the area the user picked (decision 154).
  const svgPicture = useSvgPicture(shown);
  const [areaAt, setArea] = useState<number | undefined>(undefined);
  const svgAreas = svgPicture?.kind === 'drawn' && shown.pictureDraw ? svgAreaBoxes(svgPicture.areas, shown.pictureDraw) : [];
  const [current, setCurrent] = useState<number | undefined>(undefined);
  const list = useRef<HTMLOListElement>(null);
  const viewer = useRef<HTMLElement>(null);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const heading = useRef<HTMLHeadingElement>(null);

  /**
   * The change a filter or the search hid while it was current (Stage 8 Part G, SPEC decision 178): it
   * comes back as the current change when it is shown again, unless the user picked or stepped to
   * another change meanwhile. `card` finds it again in a new result (a PDF's whole result, a
   * comparison again).
   */
  const hiddenCurrent = useRef<{ index: number; card: ChangeCard } | undefined>(undefined);
  /** The user makes a change current (a card, Previous, Next, N, P, a row of Raw Changes): what was kept is let go. */
  const choose = (index: number | undefined) => { hiddenCurrent.current = undefined; setCurrent(index); };

  // The screen changed under a keyboard or screen reader user: start them at the top. The page too: the
  // scroll position of the screen before (a long upload screen on a phone) must not carry over.
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, []);

  /**
   * The filters (Stage 8 Part E1, plan decision 4, SPEC decision 173): what is turned off. They start
   * all on for every comparison (a new comparison is a new result screen), and a comparison again (a
   * switch or the slider) keeps them as they are. A content type the result no longer has keeps its
   * setting, so it is the same if it comes back.
   */
  const [filters, setFilters] = useState<Filters>(ALL_ON);
  const contents = CONTENT_TYPES.map((type) => ({ type, count: changes.filter((c) => c.contentType === type).length }))
    .filter((c) => c.count > 0);
  /**
   * The search (Stage 8 Part F, plan decision 9, SPEC decision 177): plain text, not case-sensitive.
   * It is cleared by a new comparison (a new result screen) and kept by a comparison again.
   */
  const [query, setQuery] = useState('');
  const q = query.trim();
  const viewRows = shown.view?.rows;
  const found = q ? changes.flatMap((card, k) => (cardMatches(card, q, viewRows) ? [k] : [])) : undefined;
  const foundSet = found && new Set(found);
  /** The places in the text of both files; none for a result with no text (a picture). */
  const texts = useMemo(() => fileTexts(viewRows, shown.svgSource), [viewRows, shown.svgSource]);
  const hasText = texts.length > 0;
  const places = q && hasText ? placesIn(texts, q) : 0;
  // The list shows the changes the filters and the search both leave.
  const shows = (f: Filters) => (card: ChangeCard, k: number) => passes(f)(card) && (!foundSet || foundSet.has(k));
  const visible = changes.flatMap((card, k) => (shows(filters)(card, k) ? [k] : []));
  // A filter is on when a type is off, or a content type this result has is off.
  const filterOn = filters.types.length > 0 || contents.some((c) => filters.contents.includes(c.type));
  /**
   * The filters change: the current change is only ever one that is shown, so a current change the
   * filters now hide moves to the nearest shown one (decision 173), and comes back when they show it
   * again (decision 178; the effect below).
   */
  const applyFilters = (next: Filters) => setFilters(next);
  const toggleType = (type: ChangeType) => applyFilters({
    ...filters, types: filters.types.includes(type) ? filters.types.filter((t) => t !== type) : [...filters.types, type],
  });
  const toggleContent = (type: ContentType) => applyFilters({
    ...filters, contents: filters.contents.includes(type) ? filters.contents.filter((t) => t !== type) : [...filters.contents, type],
  });
  const showAll = () => applyFilters(ALL_ON);
  // The filters stay on the screen while any of them is on, so a filter that is on is never tucked away.
  // The "Showing 0 of 40" line is left out when the filters hide every change: the safety line in the
  // list then has the one "Show all" (decision 178). When the search hides every change, its own line
  // says so, and the "Showing" line keeps its "Show all".
  const filtersHideAll = visible.length === 0 && !(q && found!.length === 0);
  const filterBlock = (changes.length > 0 || filterOn) && (
    <FilterBlock filters={filters} contents={contents} shown={visible.length} total={changes.length} filterOn={filterOn && !filtersHideAll}
      onType={toggleType} onContent={toggleContent} onShowAll={showAll} />
  );

  // The rows of the change list, which Raw Changes follows in the same order (decision 175).
  const rows = listRows(changes, visible);
  /**
   * The order the list shows (a group's cards together, where its row is): the order Previous, Next,
   * N, P, "Change N of M" and Raw Changes all use (Stage 8 Part G, decision 178).
   */
  const order = listOrder(rows);
  /** Every card's place in the whole list, with nothing hidden: what "nearest" is measured in. */
  const placeOf = useMemo(() => new Map(listOrder(listRows(changes)).map((k, i) => [k, i])), [changes]);
  const nearestInList = (index: number) => {
    const best = nearestShown(order.map((k) => placeOf.get(k)!), placeOf.get(index) ?? 0);
    return best === undefined ? undefined : order.find((k) => placeOf.get(k) === best);
  };

  /**
   * The current change is only ever one that is shown (decisions 173 (d) and 177 (d)). When a filter
   * or the search hides it, it is kept, and the current change is the nearest shown one in the list
   * (none when nothing is shown). When it is shown again, or the search is cleared, it comes back
   * (decision 178), unless the user picked or stepped to another change meanwhile. A new result (a
   * PDF's whole result, a comparison again) finds the current and the kept change at their new places.
   */
  const before = useRef(changes);
  const orderKey = order.join(',');
  useEffect(() => {
    let now = current;
    const old = before.current;
    if (old !== changes) {
      before.current = changes;
      const find = (card: ChangeCard | undefined) => { const at = card ? changes.findIndex((c) => sameCard(c, card)) : -1; return at < 0 ? undefined : at; };
      if (now !== undefined) now = find(old[now]);
      const kept = hiddenCurrent.current;
      if (kept) { const at = find(kept.card); hiddenCurrent.current = at === undefined ? undefined : { index: at, card: kept.card }; }
    }
    const kept = hiddenCurrent.current;
    if (kept && visible.includes(kept.index)) {
      hiddenCurrent.current = undefined;
      now = kept.index;
    } else if (now !== undefined && !visible.includes(now)) {
      if (!kept) hiddenCurrent.current = { index: now, card: changes[now]! };
      now = nearestInList(hiddenCurrent.current!.index);
    }
    if (now !== current) setCurrent(now);
  }, [changes, orderKey, current]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The safety line when the filters hide every change (decision 173 (e)): no tick, never "No differences found.". */
  const noneMatch = (
    <p className="filters__none">
      {MESSAGES.noChangesMatchFilters}{' · '}
      <button type="button" className="ignore__show" onClick={showAll}>{MESSAGES.showAll}</button>
    </p>
  );

  /** The search changed: the walk through its places starts again. The current change follows the effect above. */
  useEffect(() => { setPlaceAt(-1); }, [q]);

  /**
   * Enter and Shift+Enter in the search box go to the next and previous place in the text, in the
   * open view (decision 177). A view with no text (Raw Changes, a picture view) first opens the
   * text view: Side by Side, or an SVG's Source.
   */
  const [placeAt, setPlaceAt] = useState(-1);
  const walk = useRef(0);
  const marks = () => Array.from(document.querySelectorAll<HTMLElement>('#view-panel mark.hit'));
  const stepPlace = (step: number) => {
    const all = marks();
    if (!all.length) return false;
    const to = placeAt < 0 ? (step > 0 ? 0 : all.length - 1) : (placeAt + step + all.length) % all.length;
    setPlaceAt(to);
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    all[to]!.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
    return true;
  };
  const goPlace = (step: number) => {
    if (!places || stepPlace(step)) return;
    const textTab: Tab = isSvg ? 'source' : 'side';
    if (tab !== textTab && tabs.some((t) => t.id === textTab)) { walk.current = step; setTab(textTab); }
  };
  // A new tab starts the walk again; it comes before the walk below, which a tab change may start.
  useEffect(() => { setPlaceAt(-1); }, [tab]);
  useEffect(() => {
    if (walk.current) { const step = walk.current; walk.current = 0; stepPlace(step); }
    marks().forEach((m, k) => m.classList.toggle('hit--current', k === placeAt));
  });
  const searchInput = useRef<HTMLInputElement>(null);
  const searchBox = (
    <SearchBox query={query} onChange={setQuery} onStep={goPlace} onClear={() => setQuery('')} inputRef={searchInput}
      status={q && (visible.length > 0 || found!.length > 0 || places > 0) ? MESSAGES.searchFound(found!.length, hasText ? places : undefined) : undefined} />
  );
  /** The search's safety line (decision 177): no tick, never "No differences found.". */
  const searchNone = q && found!.length === 0 ? (
    <p className="search__none">
      {places > 0 ? MESSAGES.searchOnlyText(q, places) : MESSAGES.searchNothing(q)}{' · '}
      <button type="button" className="ignore__show" onClick={() => setQuery('')}>{MESSAGES.searchClear}</button>
    </p>
  ) : undefined;

  // Previous, Next, N and P walk the changes the filters and the search leave (decisions 173, 177), in
  // the order the list shows them (decision 178).
  const at = current === undefined ? -1 : order.indexOf(current);
  const go = (index: number) => { if (visible.includes(index)) choose(index); };
  // The same function for every render, so a card of the list is drawn again only when it changes.
  const goNow = useRef(go);
  goNow.current = go;
  const pick = useCallback((index: number) => goNow.current(index), []);
  const previous = () => { if (order.length) choose(order[at < 0 ? 0 : Math.max(0, at - 1)]); };
  const next = () => { if (order.length) choose(order[at < 0 ? 0 : Math.min(order.length - 1, at + 1)]); };

  // NAV-1 for a PDF's page views (decision 148): a card takes them to its page. A card only a page can show (an image,
  // a page's layout) opens the Pages view from a text view.
  useEffect(() => {
    if (!isPdf || current === undefined) return;
    const card = changes[current];
    const at = card && cardPage(card, current, shown);
    const row = at ? rowOf(pageRowsList, at) : -1;
    if (row < 0) return;
    if (pageTab) setChosenRow(row);
    else if (card && isPageOnly(card)) { setChosenRow(row); setTab('pages'); }
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  // NAV-1 for an SVG (decision 154): a card names an element of the file, and the element is in the source view,
  // so the card opens it.
  const lastCard = useRef<ChangeCard | undefined>(undefined);
  useEffect(() => {
    if (!isSvg || current === undefined) { lastCard.current = undefined; return; }
    const card = changes[current];
    if (!card || card === lastCard.current) return;
    lastCard.current = card;
    if (tab !== 'source') setTab('source');
  }, [current, isSvg, changes]); // eslint-disable-line react-hooks/exhaustive-deps

  // NAV-1: jump to the change in whichever view is open.
  useEffect(() => {
    if (current === undefined) return;
    const card = changes[current];
    const id = card && targetId(card, current, shown);
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Raw Changes jumps too (Stage 8 Part G, plan decision 10): its row of the current change comes into sight.
    if (tab === 'raw') document.querySelector(`#view-panel [data-raw="${current}"]`)?.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
    else if (id) document.getElementById(id)?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
    if ((isPicture || pageTab) && window.matchMedia('(max-width: 1023px)').matches) {
      // One column: the pictures are above the list, and the list is not a box of its own. Keep the Previous and Next
      // bar and the pictures in view (a screen that already shows them stays where it is).
      const box = viewer.current?.getBoundingClientRect(), panes = viewer.current?.querySelector('.pv__panes')?.getBoundingClientRect();
      if (box && panes && (box.top < 0 || panes.bottom > window.innerHeight)) viewer.current?.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
    } else if (window.matchMedia('(max-width: 1023px)').matches) {
      // One column (Stage 8 Part G): the list is a box of its own above the view. Its card is brought into
      // sight inside the box only, so the page stays on the change in the view (scrollIntoView would move
      // the page back up to the list).
      const box = list.current, item = box?.querySelector(`[data-change="${current}"]`);
      if (box && item) {
        const b = box.getBoundingClientRect(), r = item.getBoundingClientRect();
        if (r.top < b.top) box.scrollTop += r.top - b.top;
        else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
      }
    } else {
      list.current?.querySelector(`[data-change="${current}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  }, [current, tab, changes]);

  // NAV-3: N for next, P for previous, and `/` to the search box (Stage 8 Part G, plan decision 10),
  // unless the user is typing in any text box or input, or using another shortcut (Ctrl, Alt, Cmd).
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); next(); }
      else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); previous(); }
      else if (e.key === '/' && searchInput.current) { e.preventDefault(); searchInput.current.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    if (tabs.length < 2) return;
    const at = tabs.findIndex((t) => t.id === tab);
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (at + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    const nextTab = tabs[to]!.id;
    setTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  const pictureView = isPicture && pictures && (
    <PictureViewer old={pictures.old} current={pictures.new} boxes={pictureBoxes(changes)} selected={current} details={shown.fileDetails} mode={tab === 'redline' || tab === 'text' || tab === 'raw' || tab === 'pages' || tab === 'source' ? 'side' : tab}
      move={given.pictures?.toNew ?? canvasRatioMove(pictures.old.size, pictures.new.size)} />
  );

  // One page of a PDF in the five picture views (Part F). A page only one file has shows that page alone.
  const pageSize = drawing?.kind === 'drawn' ? (drawing.new ?? drawing.old)?.size : undefined;
  const pageBoxes = rowBoxes(shown, pageRow, drawing?.kind === 'drawn' ? drawing.new?.size : undefined);
  const pageWait = (text: string, role: 'status' | 'alert' = 'status') => <p className="page-wait" role={role}>{text}</p>;
  const pageView = pageTab && pageRow && (
    <div className="page-views">
      <PagePicker rows={pageRowsList} counts={counts} at={rowIndex} onPick={(k) => setChosenRow(Math.max(0, Math.min(pageRowsList.length - 1, k)))} />
      {shown.pending ? pageWait(MESSAGES.pagesWaiting)
        : !drawing || drawing.kind === 'drawing' ? pageWait(MESSAGES.drawingPage)
        : drawing.kind === 'error' ? pageWait(drawing.message, 'alert')
        : pageSize && (drawing.old || drawing.new) ? (
          <>
            <PictureViewer key={rowIndex} old={drawing.old ?? drawing.new!} current={drawing.new ?? drawing.old!} boxes={pageBoxes} selected={current}
              details={shown.fileDetails} mode={tab === 'pages' ? 'side' : tab as PictureMode} move={NO_MOVE}
              missing={!drawing.old ? { side: 'old', pane: MESSAGES.noOldPage, note: MESSAGES.onlyInNewFile }
                : !drawing.new ? { side: 'new', pane: MESSAGES.noNewPage, note: MESSAGES.onlyInOldFile } : undefined} />
            {drawing.smaller && <p className="page-wait" role="status">{MESSAGES.pageDrawnSmaller}</p>}
          </>
        ) : pageWait(MESSAGES.pageNotDrawn, 'alert')}
    </div>
  );

  // An SVG pair (Stage 6 Part K2, decision 154): the source view, and the picture views of the two drawings.
  // The areas are a view onto the source changes: they are never counted, and the plain-words line says what the
  // picture shows, which may disagree with the source comparison (SPEC 3.9).
  const svgSourceView = isSvg && tab === 'source' && shown.svgSource && (
    <SvgSourceView source={shown.svgSource} current={current} details={shown.fileDetails} />
  );
  const svgArea = svgPicture?.kind === 'drawn' ? svgPicture.areas[areaAt ?? -1] : undefined;
  const svgPictureView = isSvg && tab !== 'source' && (
    <div className="svg-picture">
      {svgPicture?.kind === 'drawn' && <p className="pv__controls pv__note" role="note">{svgPicture.note}</p>}
      {svgPicture?.kind === 'error' ? <p className="page-wait" role="alert">{svgPicture.message}</p>
        : svgPicture?.kind === 'drawn' ? (
          <PictureViewer old={svgPicture.old} current={svgPicture.new} boxes={svgAreas}
            selected={areaAt === undefined ? undefined : SVG_AREA_ID + areaAt} details={shown.fileDetails}
            mode={tab as PictureMode} move={NO_MOVE} onBox={(id) => setArea(id - SVG_AREA_ID)} />
        ) : <p className="page-wait" role="status">{MESSAGES.drawingPicture}</p>}
      {svgArea && <p className="pv__controls pv__note" role="status">{MESSAGES.svgAreaSelected(formatLocation(svgArea.location), svgArea.label)}</p>}
    </div>
  );

  const tabRow = (
    <div className={`tabs${isSvg ? ' tabs--svg' : isPicture ? ' tabs--pictures' : isPdf ? ' tabs--pdf' : ' tabs--document'}`} role="tablist" aria-label="Views">
      {tabs.map((t) => (
        <button key={t.id} ref={(el) => { tabRefs.current[t.id] = el; }} type="button" role="tab"
          id={`tab-${t.id}`} aria-controls="view-panel" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1}
          className={`tab${tab === t.id ? ' tab--active' : ''}`} onClick={() => setTab(t.id)} onKeyDown={onTabKey}>
          {t.icon} {t.name}
        </button>
      ))}
    </div>
  );

  /**
   * The exports (Stage 9 Part B, plan decisions 1, 2, 4 and 9). The export model is made from the
   * result on screen and the screen's own state at the moment the export is chosen: the list order,
   * the filters, the search, the switches and their hidden counts, the slider and what it hides.
   * Only the exports that are built are in the menu. The button is off while the files are compared
   * again or a PDF's pages are still drawn: the result on screen is not the whole one then.
   */
  const exportInput = (): ExportInput => ({
    result: shown,
    order,
    filters: { types: filters.types, contents: contents.map((c) => c.type).filter((type) => filters.contents.includes(type)) },
    query: q,
    switches: { available: ignoreRow ? switchNames : [], on, hidden },
    slider: hasSlider ? { cutoff: position === DEFAULT_POSITION ? SENSITIVITY : cutoffAt(position), defaultCutoff: SENSITIVITY, hidden: hiddenAt } : undefined,
    exportedAt: new Date(),
    comparedAt,
  });
  /** The export being made, by name, while it is made: the button is off and says so. */
  const [making, setMaking] = useState<string | undefined>(undefined);
  /**
   * Why an export failed, in words. Nothing may fail silently (Stage 10 Part B, decision 186): an
   * export whose tool could not be loaded says so, under the button.
   */
  const [exportError, setExportError] = useState<string | undefined>(undefined);
  /**
   * A slow export says how far it is, and can be stopped (plan decision 10). The line and the
   * Cancel appear after about a second: a quick export is over before they are needed.
   */
  const [progress, setProgress] = useState<string | undefined>(undefined);
  const [canCancel, setCanCancel] = useState(false);
  const cancelExport = useRef<(() => void) | undefined>(undefined);
  /**
   * The export is made, and it says how far it is and whether it was stopped (plan decision 10).
   * Every export gets the same two things, so the JSON, the HTML, the PNG and the PDF report all
   * behave the same way.
   */
  const saveExport = async (name: string, extension: string, unit: 'changes' | 'pictures',
    make: (input: ExportInput, run: ExportRun) => Blob | undefined | Promise<Blob | undefined>) => {
    const input = exportInput();
    setMaking(name);
    const timer = setTimeout(() => setCanCancel(true), 1000);
    const token = { cancelled: false };
    const run: ExportRun = {
      progress: (done, total) => setProgress(unit === 'pictures'
        ? MESSAGES.exportMakingPictures(name, done, total)
        : MESSAGES.exportMakingProgress(name, done, total)),
      cancelled: () => token.cancelled,
    };
    cancelExport.current = () => { token.cancelled = true; };
    try {
      const blob = await make(input, run);
      // Nothing is saved when the export was cancelled (plan decision 10).
      if (blob) saveFile(exportFileName(shown.fileDetails.new.name, extension, input.exportedAt, zoneOffsetOf(input.exportedAt)), blob);
      setExportError(undefined);
    } catch (error) {
      // An export that fails says so (Stage 10 Part B, decision 186): a file of ours that could
      // not be loaded is the network's problem, and not the user's file's.
      setExportError(isLoadFailure(error) ? MESSAGES.partNotLoaded : MESSAGES.unsafe);
    } finally {
      clearTimeout(timer);
      setMaking(undefined);
      setProgress(undefined);
      setCanCancel(false);
      cancelExport.current = undefined;
    }
  };
  /**
   * The HTML export (Stage 9 Part C, plan decision 5): the model, and the view the result already
   * has, with its pictures drawn again as PNG (export/htmlViews.ts). The export's own "Left out"
   * lines (the page pictures that are cut, plan decision 15 (b)) go into the model's block.
   */
  const makeHtml = async (input: ExportInput, run: ExportRun) => {
    const views = await htmlViews({
      shown, order: input.order, pictures: isPicture ? pictures : undefined, imageBoxes: isPicture ? pictureBoxes(changes) : undefined,
      svg: svgPicture?.kind === 'drawn' ? { areas: svgPicture.areas, note: svgPicture.note } : undefined,
      pdfFiles: isPdf ? pdfFiles : undefined,
      onPicture: (done, all) => run.progress?.(done, all),
      cancelled: run.cancelled,
    });
    // A stopped export makes no file (plan decision 10).
    if (run.cancelled()) return undefined;
    return new Blob([renderHtml(exportModel(input, views.leftOut ?? []), input, views)], { type: 'text/html' });
  };
  /**
   * The PNG export (Stage 9 Part D, plan decision 6): the model, and the views the picture holds:
   * the pairs of pictures (an image pair, an SVG's drawings, a PDF's page pairs), the key of the
   * changes that are shown as boxes, and the changed places of the documents.
   */
  const makePng = async (input: ExportInput, run: ExportRun) => {
    const model = exportModel(input);
    const views = await pngViews({
      shown, model, order: input.order,
      pictures: isPicture ? pictures : undefined, imageBoxes: isPicture ? pictureBoxes(changes) : undefined,
      svg: svgPicture?.kind === 'drawn' ? { areas: svgPicture.areas, note: svgPicture.note } : undefined,
      pdfFiles: isPdf ? pdfFiles : undefined,
      cancelled: run.cancelled,
    });
    // A stopped export makes no picture (plan decision 10).
    if (run.cancelled()) return undefined;
    return pngBlob(model, input, views, run);
  };
  /**
   * The PDF report (Stage 9 Part E2a, plan decisions 1, 7, 8 and 10): the model, the plan of the
   * report (its summary page and its changes) and the pictures, drawn as the report reaches each
   * change. The report says how far it is, and Cancel stops it: nothing is saved then.
   */
  const makePdf = async (input: ExportInput, run: ExportRun) => {
    const views = await pdfViews({ shown, order: input.order, pdfFiles: isPdf ? pdfFiles : undefined });
    const model = exportModel(input, views.leftOut);
    const plan = buildReport({ model, input, words: views.words, ...(views.drawings ? { drawings: views.drawings } : {}) });
    const pdf = await PdfMaker.create();
    const finished = await drawPdfReport(pdf, plan, {
      pictureOf: views.pictureOf,
      onProgress: (done, total) => run.progress?.(done, total),
      cancelled: run.cancelled,
    });
    if (!finished) return undefined;
    return new Blob([pdf.bytes()], { type: 'application/pdf' });
  };
  const exportChoices: readonly ExportChoice[] = [
    { id: 'json', name: MESSAGES.exportJson, hint: MESSAGES.exportJsonHint, run: () => void saveExport(MESSAGES.exportJson, 'json', 'changes', (input) => jsonBlob(exportModel(input))) },
    { id: 'html', name: MESSAGES.exportHtml, hint: MESSAGES.exportHtmlHint, run: () => void saveExport(MESSAGES.exportHtml, 'html', 'pictures', makeHtml) },
    { id: 'png', name: MESSAGES.exportPng, hint: MESSAGES.exportPngHint, run: () => void saveExport(MESSAGES.exportPng, 'png', 'pictures', makePng) },
    { id: 'pdf', name: MESSAGES.exportPdf, hint: MESSAGES.exportPdfHint, run: () => void saveExport(MESSAGES.exportPdf, 'pdf', 'changes', makePdf) },
  ];
  // The SVG's drawings are drawn as soon as the result opens: an export made before they are ready
  // would hold no picture, so the button is off until they are (decision 2).
  const svgDrawing = isSvg && svgPicture?.kind === 'drawing';
  const exportOff = making ? (canCancel && progress ? progress : making === MESSAGES.exportPdf ? MESSAGES.exportMakingReport : MESSAGES.exportMaking(making)) : askedFor ? MESSAGES.exportOffComparing
    : svgDrawing ? MESSAGES.exportOffDrawing : shown.pending ? MESSAGES.exportOffPages : undefined;

  // Decision 64: what a Word result does not compare. Quiet information, never a change and never counted.
  const info = shown.notices.filter((m) => INFO_NOTICES.has(m));
  const notices = shown.notices.filter((m) => !INFO_NOTICES.has(m)
    && (changes.length > 0 || (m !== MESSAGES.identical && m !== MESSAGES.noDifferences)));
  const verdict = shown.notices.find((m) => m === MESSAGES.identical || m === MESSAGES.noDifferences);
  const infoLines = info.length > 0 && (
    <ul className="info-notes">
      {info.map((m) => <li key={m}><InfoIcon /> {m}</li>)}
    </ul>
  );

  return (
    <main className="results" id="main">
      <div className="results__head">
        <button type="button" className="icon-button" onClick={onBack} aria-label="Back to your files"><ArrowLeftIcon /></button>
        <div className="results__title">
          <h1 ref={heading} tabIndex={-1}>{shown.fileDetails.new.name}</h1>
          {changes.length > 0 && <Summary changes={changes} />}
          {(changes.length > 0 || slider) && infoLines}
          {changes.length > 0 && shown.pending && <PicturesPending progress={shown.pending} />}
        </div>
        {/* Stage 9 Part B (plan decision 2): the Export Report button at the right of the head, as the mockup
            draws it, and "Processed on your device" under it. */}
        <div className="results__side">
          <ExportMenu choices={exportChoices} offReason={exportOff} gps={holdsGps(changes, order)} error={exportError}
            onCancel={canCancel && cancelExport.current ? () => cancelExport.current?.() : undefined} />
          <p className="device-note"><ShieldIcon /> Processed on your device</p>
        </div>
      </div>

      {notices.map((m) => <p key={m} className="message" role="status">{m}</p>)}

      {/* A file of ours could not be loaded while the comparison ran: the network is the problem,
          and the result is on screen anyway (Stage 10 Part B, decision 186). */}
      {shown.load && <p className="message message--error" role="alert">{MESSAGES.partNotLoaded}</p>}

      {/* A result with the slider always keeps the two columns, so the slider is one element that never moves and
          keeps focus while the list goes from many cards to none and back (Stage 8 Part B, decision 11).
          A result with the Ignore row keeps them too (Stage 8 Part D): a switch that is on must stay on the
          screen, even when it hides every change, so the user can turn it off again. */}
      {changes.length === 0 && !slider && !ignoreRow ? (
        // RES-5. The engine says which: identical bytes, or no differences.
        <section className="nothing" role={shown.pending ? undefined : 'status'}>
          {/* Nothing found so far, pages still drawn (Part E): no tick until every page is checked. */}
          {shown.pending ? <PicturesPending progress={shown.pending} /> : <span className="nothing__icon"><CheckIcon /></span>}
          {/* Only the engine's own verdict: a result it has not checked in full never reads "No differences found." */}
          {verdict && <h2>{verdict}</h2>}
          <p>{shown.fileDetails.old.name} • {shown.fileDetails.new.name}</p>
          {infoLines}
          {/* A picture pair with nothing changed still opens every view, and so does an SVG (decision 154). */}
          {(pictureView || pageView || svgSourceView || svgPictureView) && <>{tabRow}<div id="view-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="view">{pictureView || pageView || svgSourceView || svgPictureView}</div></>}
          <FileDetailsPanel shown={shown} />
        </section>
      ) : (
        <div className={`results__body${isPicture ? ' results__body--pictures' : ''}`}>
          <aside className="changes" aria-labelledby="changes-title">
            <h2 id="changes-title">Changes</h2>
            {(changes.length > 0 || q) && searchBox}
            {filterBlock}
            {ignoreRow}
            {slider}
            {hiddenAt > 0 && (
              <p className="sensitivity__hidden">
                {MESSAGES.hiddenAtSensitivity(hiddenAt)}{' · '}
                <button type="button" className="sensitivity__show" onClick={showThem}>Show them</button>
              </p>
            )}
            {changes.length === 0 ? (
              // The slider left no area, or a switch hid every change: the engine's own verdict in
              // place of the list (RES-5). When something is hidden, that verdict would be false, so
              // the screen says what is really the case instead, without a tick (decision 172).
              <div className="changes__nothing" role={shown.pending ? undefined : 'status'}>
                {shown.pending ? <PicturesPending progress={shown.pending} />
                  : hiddenSomething ? <p>{isPicture ? MESSAGES.noChangesAtSensitivity : MESSAGES.noChangesWithSwitches}</p>
                  : <span className="nothing__icon"><CheckIcon /></span>}
                {!hiddenSomething && verdict && <p>{verdict}</p>}
              </div>
            ) : visible.length === 0 ? (
              // The filters hide every change (decision 173): never a tick and never "No differences
              // found.", because the files differ and the changes are only hidden.
              <div className="changes__nothing" role="status">{searchNone ?? noneMatch}</div>
            ) : (
              <ol ref={list} className={`changes__list${isPicture ? ' changes__list--pictures' : ''}`}>
                {rows.map((row) => (row.kind === 'card' ? (
                  <li key={row.index}><ChangeButton card={changes[row.index]!} index={row.index} isCurrent={current === row.index} go={pick} /></li>
                ) : (
                  <ChangeGroup key={`group-${row.first}`} first={row.first} members={row.members} changes={changes} current={current} go={pick}
                    options={Object.fromEntries(on.map((s) => [s, true])) as CompareOptions} />
                )))}
              </ol>
            )}
            <FileDetailsPanel shown={shown} />
          </aside>

          <section className="viewer" aria-label="Document" ref={viewer}>
            {tabRow}

            {visible.length > 0 && <div className="stepper">
              <button type="button" className="pill" onClick={previous} disabled={at === 0} aria-keyshortcuts="P">
                <ChevronUpIcon /> Previous
              </button>
              <span className="stepper__where" aria-live="polite">
                {at < 0
                  ? `${visible.length} ${visible.length === 1 ? 'change' : 'changes'}`
                  : `Change ${at + 1} of ${visible.length}${stepAmount(changes[current!])}`}
              </span>
              <button type="button" className="pill" onClick={next} disabled={at === visible.length - 1} aria-keyshortcuts="N">
                Next <ChevronDownIcon />
              </button>
              <span className="stepper__keys">Keys: <kbd>P</kbd> previous, <kbd>N</kbd> next, <kbd>/</kbd> search</span>
            </div>}

            {/* Stage 12 Part E4, decision 12.15: the colours are off for a pair over 100 KB, and
                this quiet line says so, above the view, in the site's own quiet-line style (the
                same one as the "page drawn smaller" line). */}
            {isCode && !coloursOn && <p className="page-wait" role="status">{MESSAGES.coloursOff}</p>}

            {/* Stage 12 Part J, round 3, the owner's answer 12.32: a very long line is drawn
                shorter, around its change, and the quiet line says so. */}
            {longLine && <p className="page-wait" role="status">{MESSAGES.lineDrawnShorter}</p>}

            <div id="view-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={`view${isCode ? ' view--code' : ''}`}>
              <SearchQuery.Provider value={q}>
              <CodeContext.Provider value={codeLanguages}>
              {tab === 'raw' ? (
                <RawChanges changes={changes} order={order} current={current}
                  onPick={(k) => { choose(k); setTab(lastView.current); }}
                  empty={changes.length > 0 ? searchNone ?? noneMatch
                    : <p>{hiddenSomething ? MESSAGES.noChangesWithSwitches : verdict}</p>} />
              ) : pageView || svgSourceView || svgPictureView || (shown.view ? (tab === 'side'
                ? <SideBySide rows={shown.view.rows} current={current} shown={shown} />
                : tab === 'text' ? <TextView rows={shown.view.rows} current={current} />
                : <Redline rows={shown.view.rows} current={current} changes={changes} />) : pictureView)}
              </CodeContext.Provider>
              </SearchQuery.Provider>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
