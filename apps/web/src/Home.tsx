// The home screen from docs/mockup.jpg: two upload boxes, Compare Files, the
// V1 format cards. Runs the front desk, then the comparison in the worker.
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { LIMITS, MESSAGES, checkFiles, detectFormat, displayNameOf, readFile, type InputFile, type PagesProgress, type Refusal } from '@diffdoc/engine';
import { comparer, formatSize } from './comparer.ts';
import { WORD_PICTURES_FROM, WORD_PICTURES_SHARE, QUICK_SHARE, comparisonFraction, pagesFraction, scansFraction, type PagesSeen } from './pageProgress.ts';
import type { Shown } from './Result.tsx';
import { ChevronDownIcon, CloseIcon, FileIcon, ImageIcon, PenIcon, ShieldIcon, SourceIcon, SwapIcon, UploadIcon } from './icons.tsx';
// Stage 12 Part G: the catalogue of the Text & Code family is the ONE source of the home page's
// list (the plan's section 9). It is read from the engine's own file, never written out by hand,
// so a format that is not in the catalogue is never shown and a format that is in it is shown
// once, under its own group.
import { CODE_FORMATS, CODE_GROUPS } from '../../../packages/engine/src/intake/codeFormats.ts';

export type Side = 'old' | 'new';

/** A file the user picked, read into memory. It never leaves the device (PRV-1). */
export interface Chosen {
  readonly input: InputFile;
  /**
   * The File itself: a PDF pair is passed to the worker as Files, so each page worker reads its own bytes (Stage 6 Part C2).
   * The file's size is always here, even when the bytes are let go (Stage 10 Part E).
   */
  readonly file: File;
  /** The real type, from the bytes (IN-3). Absent when the engine does not support it. */
  readonly type: string | undefined;
}

export type ChosenFiles = Readonly<Record<Side, Chosen | undefined>>;

/**
 * The two pasted texts (Stage 12 Part F): the old text and the new text, in the page's memory.
 *
 * They live here, in the page, and in the comparison worker: nothing is sent anywhere (PRV-1).
 * The page holds them (not this screen), so Back keeps them and New Comparison empties them.
 */
export interface PastedTexts {
  readonly old: string;
  readonly new: string;
}

/** The two boxes of the paste path, empty. */
export const NO_PASTED: PastedTexts = { old: '', new: '' };

/**
 * A group of formats under a card (Stage 12 Part G, the plan's section 9).
 */
interface FormatGroup {
  readonly id: string;
  /** The name of the group, as the button shows it. */
  readonly name: string;
  /** The formats of the group, as the list writes them (the plan's section 9 sketch). */
  readonly formats: readonly string[];
}

/**
 * A card of the "Supported formats" row (Stage 12 Part G, the plan's section 9).
 */
interface FormatCard {
  readonly id: string;
  readonly title: string;
  readonly icon: ReactNode;
  readonly tone: string;
  /** The few formats the closed card shows. */
  readonly summary: readonly string[];
  /** The groups under the card. A card with none opens nothing (Images and Vector). */
  readonly groups: readonly FormatGroup[];
  /**
   * Whether the closed card says "and more" under its formats. The Documents card says the
   * formats it compares and nothing else (the owner's answer of 2026-12-13, 13.28); Text & Code
   * shows three of its 156 formats, so it keeps the words.
   */
  readonly more: boolean;
}

/**
 * The groups of the Text & Code card: the six groups of the plan's section 4, with every format
 * of the engine's own catalogue under its own group. The catalogue is the one source, so the list
 * on the screen is the list the engine accepts.
 */
const CODE_GROUPS_OF_THE_CARD: readonly FormatGroup[] = CODE_GROUPS.map((group) => ({
  id: `code-${group.id}`,
  name: group.name,
  formats: CODE_FORMATS.filter((entry) => entry.group === group.id).map((entry) => entry.label),
}));

/**
 * The groups of the Documents card (the plan's section 9): "PDF" (PDF) and "Word documents".
 *
 * PDF is never listed under word-processing (the owner's decision 4), and only formats DiffDoc
 * really compares are ever shown: nothing is marked "coming soon" (the owner's decision 4).
 * Stage 13 Part F (the owner's answer of 2026-12-08 to 13.8, Option A): the "Word documents" group
 * grows to DOCX, ODT, RTF and DOC now that all three readers are on the site.
 */
const DOCUMENT_GROUPS_OF_THE_CARD: readonly FormatGroup[] = [
  { id: 'document-pdf', name: 'PDF', formats: ['PDF'] },
  { id: 'document-word', name: 'Word documents', formats: ['DOCX', 'ODT', 'RTF', 'DOC'] },
];

/**
 * The four cards of the "Supported formats" row (Stage 12 Part G, the plan's section 9).
 *
 * Documents and Text & Code are real buttons with aria-expanded: they open their groups under
 * them, and each group opens its own formats. Images and Vector have no second level: they are
 * not buttons and they open nothing. Stage 13 Part F: the Documents card's own line grows with
 * the formats that are built (13.8, Option A); the mockup's own style (the formats written in the
 * card) is kept. Stage 13 Parts F and G, round 2 (the owner's answer of 2026-12-13, 13.28): the
 * Documents card's line no longer says "and more"; it reads "PDF DOCX ODT RTF DOC".
 */
const FORMAT_CARDS: readonly FormatCard[] = [
  { id: 'documents', title: 'Documents', icon: <FileIcon />, tone: 'red', summary: ['PDF', 'DOCX', 'ODT', 'RTF', 'DOC'], groups: DOCUMENT_GROUPS_OF_THE_CARD, more: false },
  { id: 'code', title: 'Text & Code', icon: <SourceIcon size={20} />, tone: 'blue', summary: ['TXT', 'MD', 'JS'], groups: CODE_GROUPS_OF_THE_CARD, more: true },
  { id: 'images', title: 'Images', icon: <ImageIcon />, tone: 'blue', summary: ['PNG', 'JPG', 'JPEG', 'WEBP'], groups: [], more: false },
  { id: 'vector', title: 'Vector', icon: <PenIcon />, tone: 'blue', summary: ['SVG'], groups: [], more: false },
];

/** The site's folder of pdf.js files (fonts and fallbacks, SPEC Stage 6 decision 131), for the page workers. */
const PDFJS_ASSETS = new URL(`${import.meta.env.BASE_URL}pdfjs/`, location.href).href;

/** Byte for byte the same: the engine says so at once (MESSAGES.identical), with no page to read. */
function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return false;
  return true;
}

/**
 * The bytes of a pasted text (Stage 12 Part F): UTF-8, the way the TXT reader reads a file's bytes
 * (packages/engine/src/readers/txt/read.ts:16). The limit is a limit on bytes, not on characters,
 * so a text of multi-byte characters is measured the same way a file is.
 */
const pastedBytes = (text: string): Uint8Array => new TextEncoder().encode(text);

/**
 * The names of the two in-memory files of the paste path (Stage 12 Part F).

 * The front desk recognises a file by its ending, and only by its ending for a text file
 * (packages/engine/src/intake/detect.ts:69, `entryForFile(name, extensionOf(name))`), so the two
 * in-memory files end in ".txt" and are read by the TXT reader, exactly like two .txt files. The
 * site shows the name without the ending: "Pasted old text" and "Pasted new text" (the plan's
 * section 8, and the owner's wording of 2026-11-28).
 */
const pastedFileName = (side: Side): string =>
  `${side === 'old' ? MESSAGES.pastedOldName : MESSAGES.pastedNewName}.txt`;

/**
 * The names the result screen, the File details panel and every export show for a pasted pair
 * (Stage 12 Part F): the name the owner chose, without the ending the front desk needed.
 */
function withPastedNames<T extends { readonly kind: 'result'; readonly fileDetails: { readonly old: { readonly name: string }; readonly new: { readonly name: string } } }>(outcome: T): T {
  return {
    ...outcome,
    fileDetails: {
      old: { ...outcome.fileDetails.old, name: MESSAGES.pastedOldName },
      new: { ...outcome.fileDetails.new, name: MESSAGES.pastedNewName },
    },
  };
}

/** Why a comparison stopped: an engine MESSAGES string, and the file it is about. */
export interface Stopped { readonly message: string; readonly file?: Side | 'both'; readonly refused?: true }

/**
 * Scrolls a box of the paste path into view when it takes the focus (Stage 12 Part F).
 *
 * WebKit does not scroll a focused text area into view: on a phone the box the user is typing in
 * can be below the fold, with the caret out of sight. The site scrolls it into view itself, the
 * least amount, so the box is on the screen in every browser.
 */
const showTheBox = (box: HTMLTextAreaElement): void => {
  box.scrollIntoView?.({ block: 'nearest' });
};

type Phase =
  | { readonly kind: 'idle' }
  | { readonly kind: 'reading' }
  /**
   * `reading`: while a PDF pair's pages are read, MESSAGES.readingPage; while the scanned pages are
   * read, MESSAGES.readingScans; during a Word pair's picture step, MESSAGES.comparingPictures.
   * `scans`: the scanned pages that are being read (Stage 7 Part E, decision 14): how many there are,
   * so the site can say how long the reading may take. `scanReading` is the line of the reading, and
   * it takes the place of the line of the pages once the reading has started: the reading is most of
   * the time.
   */
  | {
    readonly kind: 'comparing'; readonly fraction: number; readonly reading?: string;
    readonly scans?: { readonly pages: number }; readonly scanReading?: string;
  }
  /** Every message shown here is an engine MESSAGES string, word for word. */
  | {
    readonly kind: 'stopped'; readonly message: string; readonly file?: Side | 'both';
    /** The paste path (Stage 12 Part F): the box of the pasted text the message is about. */
    readonly paste?: Side;
  };

/** Reads a file the user picked, unless the front desk refuses it first (IN-5): a refused file is never loaded. */
export async function readChosen(file: File, side: Side): Promise<Chosen | Refusal> {
  const read = await readFile(file, side);
  if (read.kind === 'refused') return read;
  const detected = detectFormat(read.file.bytes, read.file.name);
  // The type under the file's name is the file's own name (Stage 12 Part H, the owner's answer
  // 12.24): "Python" for a .py file, "TXT" for a .txt file, "PDF" for a PDF.
  return { input: read.file, file, type: detected.supported ? displayNameOf(read.file.name, detected.format) : undefined };
}

/**
 * Reads a chosen file, or says that the file cannot be read any more (Stage 10 Part E2): the file
 * was changed, moved or deleted on the disk after it was chosen, so the browser cannot read it.
 * That is not a damaged file, and it has its own message (MESSAGES.fileUnreadable).
 */
export async function readChosenOrUnreadable(file: File, side: Side): Promise<Chosen | Refusal | 'unreadable'> {
  try {
    return await readChosen(file, side);
  } catch {
    return 'unreadable';
  }
}

/**
 * A chosen file without the bytes the page read (Stage 10 Part E). The page lets them go when a PDF
 * pair is compared: the comparison worker reads the files themselves (the Files the user chose), so
 * the page's copy of a 40 MB PDF is only needed for the front desk's checks, and holding it while
 * the pages are drawn costs the renderer tens of megabytes for nothing. The file itself stays, so
 * the bytes can be read again when the same pair is compared again.
 */
const withoutBytes = (chosen: Chosen): Chosen => ({
  ...chosen,
  input: { name: chosen.input.name, bytes: new Uint8Array(0) },
});

function UploadBox({ side, chosen, disabled, flagged, onChoose, onClear }: {
  side: Side; chosen: Chosen | undefined; disabled: boolean; flagged: boolean;
  onChoose: (file: File) => void; onClear: () => void;
}) {
  const isOld = side === 'old';
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const title = isOld ? 'Old version' : 'New version';
  const take = (files: FileList | null) => {
    const file = files?.[0];
    if (file) onChoose(file);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    if (!disabled) take(event.dataTransfer.files);
  };
  /**
   * The words on the button, and the name a screen reader reads. The name starts with the words that
   * are on the button, so the visible text is part of it (WCAG 2.5.3, label in name): a user who sees
   * "Click to upload or drag and drop" hears the same words.
   */
  const main = chosen ? chosen.input.name : 'Click to upload or drag and drop';
  const hint = chosen
    ? `${formatSize(chosen.file.size)}${chosen.type ? ` · ${chosen.type}` : ''}`
    : isOld ? 'Old file (previous version)' : 'New file (current version)';
  const name = chosen
    ? `${title}: ${main} ${hint}. Click to choose a different file or drag and drop.`
    : `${title}: ${main} ${hint}`;
  return (
    <section className={`upload-card${flagged ? ' upload-card--flagged' : ''}`} aria-labelledby={`${side}-title`}>
      <header className="upload-card__head">
        <span className={`badge badge--${isOld ? 'red' : 'green'}`}><FileIcon /></span>
        <h2 id={`${side}-title`}>{title}</h2>
      </header>
      <input ref={input} type="file" className="visually-hidden" tabIndex={-1} aria-hidden="true"
        onChange={(e) => { take(e.target.files); e.target.value = ''; }} />
      <button type="button" className={`dropzone${over ? ' dropzone--over' : ''}${chosen ? ' dropzone--chosen' : ''}`}
        disabled={disabled} onClick={() => input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); if (!disabled) setOver(true); }}
        onDragLeave={() => setOver(false)} onDrop={onDrop}
        aria-label={name}>
        {chosen ? (
          <>
            <FileIcon size={26} />
            <span className="dropzone__main dropzone__name">{main}</span>
            <span className="dropzone__hint"> {hint}</span>
          </>
        ) : (
          <>
            <UploadIcon />
            <span className="dropzone__main">{main}</span>
            <span className="dropzone__hint"> {hint}</span>
          </>
        )}
      </button>
      {chosen && (
        <button type="button" className="clear-button" onClick={onClear} disabled={disabled}
          aria-label={`Remove ${chosen.input.name} from ${title.toLowerCase()}`}>
          <CloseIcon /> Remove
        </button>
      )}
    </section>
  );
}

/**
 * The width from which the four cards sit in one row (the plan's sketch).
 *
 * Below it the groups open INSIDE the card (layout A); from it they open in ONE panel under the
 * whole row (layout B), and the four cards stay one even row. The width is the one where the row
 * of cards fits in four columns: each column is at least 220 px and the gap is 16 px, so four
 * columns need 928 px of the page's own width, which is 968 px of the screen (the page's own
 * padding is 20 px on each side).
 */
const WIDE_PANEL_FROM = 968;

/** The id of the panel's heading (the name of the group that is open). */
const PANEL_HEADING_ID = 'formats-panel-heading';

/** The id of a group's button, so that the list of its formats can be tied to it. */
const groupButtonId = (group: FormatGroup): string => `format-group-${group.id}`;

/**
 * Whether the page is wide enough for the panel (the owner's answer of 2026-11-29, question 12.17).
 *
 * On a desktop, opening Documents or Text & Code opens one full-width panel under the whole row of
 * cards, and the four cards stay one even row. On a phone (one card per row) the list opens inside
 * the card. The page is measured, not guessed: the row of cards is a grid, and the width where it
 * holds four cards is the width where the panel can be one panel under the whole row.
 */
function useWidePanel(): boolean {
  // The test screen (jsdom) has no matchMedia: there, the groups open inside the card.
  const [wide, setWide] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function' &&
    window.matchMedia(`(min-width: ${WIDE_PANEL_FROM}px)`).matches);
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(`(min-width: ${WIDE_PANEL_FROM}px)`);
    const update = () => setWide(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return wide;
}

/**
 * The button of a group: its name and its arrow.
 *
 * The arrow is always in the same place: at the right end of the group's first line, whatever the
 * length of the name (the reviewer's correction of 2026-11-29).
 */
function FormatGroupButton({ group, open, onClick }: {
  group: FormatGroup; open: boolean; onClick: () => void;
}) {
  return (
    <button type="button" id={groupButtonId(group)} className="format-card__group-button" aria-expanded={open} onClick={onClick}>
      <span className="format-card__chevron" aria-hidden="true"><ChevronDownIcon /></span>
      <span className="format-card__group-name">{group.name}</span>
    </button>
  );
}

/**
 * The formats of a group: a plain list.
 *
 * `labelledBy` ties the list to the heading above it (the panel's heading with the group's name),
 * so a screen reader says which group's formats it is reading.
 */
function FormatList({ group, labelledBy }: { group: FormatGroup; labelledBy?: string | undefined }) {
  return (
    <ul className="format-card__formats-list" aria-labelledby={labelledBy}>
      {group.formats.map((format) => <li key={format}>{format}</li>)}
    </ul>
  );
}

/** The groups of a card, inside the card (layout A). */
function FormatGroupsInCard({ card, openGroup, onGroup }: {
  card: FormatCard; openGroup: string | undefined; onGroup: (id: string) => void;
}) {
  return (
    <ul className="format-card__groups">
      {card.groups.map((group) => {
        const open = openGroup === group.id;
        return (
          <li key={group.id} className="format-card__group">
            <FormatGroupButton group={group} open={open} onClick={() => onGroup(group.id)} />
            {open && <FormatList group={group} labelledBy={groupButtonId(group)} />}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The groups of a card, in the panel under the whole row (the owner's answer of 2026-11-29,
 * question 12.17).
 *
 * The groups are buttons in the panel, and the group that is open shows its formats under them,
 * under a heading with the group's name. The list is tied to that heading (aria-labelledby), so a
 * screen reader says which group's formats it is reading.
 */
function FormatGroupsInPanel({ card, openGroup, onGroup }: {
  card: FormatCard; openGroup: string | undefined; onGroup: (id: string) => void;
}) {
  const open = card.groups.find((group) => group.id === openGroup);
  return (
    <div className="formats__panel">
      <ul className="format-card__groups">
        {card.groups.map((group) => (
          <li key={group.id} className="format-card__group">
            <FormatGroupButton group={group} open={group.id === openGroup} onClick={() => onGroup(group.id)} />
          </li>
        ))}
      </ul>
      {open && (
        <>
          <h3 className="formats__panel-heading" id={PANEL_HEADING_ID}>{open.name}</h3>
          <FormatList group={open} labelledBy={PANEL_HEADING_ID} />
        </>
      )}
    </div>
  );
}

/**
 * The "Supported formats" row (Stage 12 Part G, the plan's section 9): the four cards and the
 * two-level list.
 *
 * A card with groups (Documents, Text & Code) is a real button with aria-expanded: it opens the
 * groups under it, and each group is a real button with its own aria-expanded that opens the
 * formats of that group. One level is open at a time, and tapping an open card closes it.
 *
 * The focus never moves: the buttons stay where they are and the lists are drawn under them.
 *
 * On a desktop (from the width where the four cards sit in one row) the groups open in ONE panel
 * under the whole row, so the four cards stay one even row; the panel's buttons come right after
 * the row of cards, so the keyboard follows the screen. On a phone (one card per row) the groups
 * open inside the card (the owner's answer of 2026-11-29, question 12.17).
 */
function FormatCards({ openCard, openGroup, onCard, onGroup }: {
  openCard: string | undefined;
  openGroup: string | undefined;
  onCard: (id: string) => void;
  onGroup: (id: string) => void;
}) {
  const wide = useWidePanel();
  const opened = FORMAT_CARDS.find((card) => card.id === openCard);
  return (
    <section className="formats" aria-labelledby="formats-title">
      <h2 id="formats-title">Supported formats:</h2>
      <ul className="formats__grid">
        {FORMAT_CARDS.map((card) => {
          const open = openCard === card.id;
          const expandable = card.groups.length > 0;
          return (
            <li key={card.id} className={`format-card${open ? ' format-card--open' : ''}`}>
              <span className={`badge badge--${card.tone}`}>{card.icon}</span>
              <div className="format-card__body">
                {expandable ? (
                  <h3 className="format-card__title">
                    <button type="button" className="format-card__button" aria-expanded={open}
                      aria-label={`${card.title} ${card.summary.join(' ')}${card.more ? ' and more' : ''}`}
                      onClick={() => onCard(card.id)}>
                      <span className="format-card__name">{card.title} </span>
                      <span className="format-card__formats">
                        {card.summary.map((format) => <span key={format}>{format} </span>)}
                      </span>
                      {card.more && <span className="format-card__more">and more</span>}
                      <span className="format-card__chevron" aria-hidden="true"><ChevronDownIcon /></span>
                    </button>
                  </h3>
                ) : (
                  <>
                    <h3 className="format-card__title"><span className="format-card__name">{card.title}</span></h3>
                    <p className="format-card__formats">
                      {card.summary.map((format) => <span key={format}>{format} </span>)}
                    </p>
                  </>
                )}
                {!wide && open && (
                  <FormatGroupsInCard card={card} openGroup={openGroup} onGroup={onGroup} />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {wide && opened && (
        <FormatGroupsInPanel card={opened} openGroup={openGroup} onGroup={onGroup} />
      )}
    </section>
  );
}

export function Home({ files, setFiles, pasted, setPasted, onResult, onStopped, stopped }: {
  files: ChosenFiles;
  setFiles: (update: (files: ChosenFiles) => ChosenFiles) => void;
  /** The two pasted texts (Stage 12 Part F). They live in the page, so Back keeps them. */
  pasted: PastedTexts;
  setPasted: (update: (pasted: PastedTexts) => PastedTexts) => void;
  /** `replaces`: the result this one updates (a PDF's result so far, Stage 6 Part E); see App. */
  onResult: (result: Shown, replaces?: Shown) => void;
  /** A PDF comparison stopped after its result so far was shown: back here, with the message. */
  onStopped?: (why: Stopped, replaces: Shown) => void;
  /** Shown when this screen opens: why the last comparison stopped. */
  stopped?: Stopped | undefined;
}) {
  const [phase, setPhase] = useState<Phase>(stopped ? { kind: 'stopped', ...stopped } : { kind: 'idle' });
  /**
   * The pair was refused as a whole (Stage 7 polish): the Compare Files button is off until a
   * file is removed or changed, as after the 50 MB refusal. The same pair would be refused
   * again, so pressing the button again would only repeat the message.
   */
  const [refused, setRefused] = useState(stopped?.refused === true);
  /**
   * The "Supported formats" row (Stage 12 Part G, the plan's section 9): the card whose groups are
   * open and the group whose formats are open. One level is open at a time.
   */
  const [openCard, setOpenCard] = useState<string | undefined>(undefined);
  const [openGroup, setOpenGroup] = useState<string | undefined>(undefined);
  const compareButton = useRef<HTMLButtonElement>(null);
  const busy = phase.kind === 'comparing' || phase.kind === 'reading';
  const ready = files.old !== undefined && files.new !== undefined && !busy && !refused;
  // A file removed or changed ends the refusal: the button may be pressed again.
  const seenFiles = useRef(files);
  const seenPasted = useRef(pasted);
  useEffect(() => {
    if (seenFiles.current === files && seenPasted.current === pasted) return;
    seenFiles.current = files;
    seenPasted.current = pasted;
    setRefused(false);
  }, [files, pasted]);

  /**
   * The paste path (Stage 12 Part F): the two texts, measured in UTF-8 bytes, and the limit they
   * are held to (LIMITS.textBytes, the limit a .txt file has).
   *
   * The bytes are measured again only when the text changes, so a big pasted text is not measured
   * on every keystroke of the other box.
   */
  const oldBytes = useMemo(() => pastedBytes(pasted.old), [pasted.old]);
  const newBytes = useMemo(() => pastedBytes(pasted.new), [pasted.new]);
  /** The box whose text is over the limit, and how big it is. */
  const overLimit = (bytes: Uint8Array, side: Side) =>
    bytes.length > LIMITS.textBytes ? { side, bytes: bytes.length } : undefined;
  const tooBig = overLimit(oldBytes, 'old') ?? overLimit(newBytes, 'new');
  /** The button is off until both boxes hold at least one character, and while a text is over the limit. */
  const pasteReady = pasted.old.length > 0 && pasted.new.length > 0 && !tooBig && !busy;

  /**
   * A text is typed or pasted into a box (Stage 12 Part F). The limit is checked as the text is
   * typed, so the button is off before a comparison could start, and the box over the limit is
   * flagged the way a refused file is flagged.
   */
  const changePasted = (side: Side, text: string) => {
    setPasted((p) => ({ ...p, [side]: text }));
    const bytes = pastedBytes(text).length;
    if (bytes > LIMITS.textBytes) {
      // Stage 12 Part H, the owner's answer of 2026-11-30, 12.22: a pasted text over its limit
      // is a text and not a file, so it says so.
      setPhase({ kind: 'stopped', message: MESSAGES.pastedTextTooLarge(bytes, LIMITS.textBytes), paste: side });
    } else if (phase.kind === 'stopped' && phase.paste === side) {
      // The text is back under the limit: the refusal is gone.
      setPhase({ kind: 'idle' });
    }
  };

  const choose = async (side: Side, file: File) => {
    setPhase({ kind: 'reading' });
    const chosen = await readChosenOrUnreadable(file, side);
    if (chosen === 'unreadable') {
      // The file cannot be read any more (it was changed or moved on the disk): that box is left empty.
      setFiles((f) => ({ ...f, [side]: undefined }));
      setPhase({ kind: 'stopped', message: MESSAGES.fileUnreadable, file: side });
      return;
    }
    if ('kind' in chosen) {
      // Refused before it was read, so that box is left empty.
      setFiles((f) => ({ ...f, [side]: undefined }));
      setPhase({ kind: 'stopped', message: chosen.message, file: side });
      return;
    }
    setFiles((f) => ({ ...f, [side]: chosen }));
    setPhase({ kind: 'idle' });
  };

  /**
   * A PDF pair (Stage 6 Part C2): the Files go to the worker, whose page workers read the pages first ("Reading
   * page N of M"), then the text is compared. The bar gives the page reading PAGE_SHARE of its length. When pages
   * must be drawn as pictures (Part E, decision 145), the result so far is shown first, with its picture progress
   * (`shown.pending`), and the whole result replaces it. `early.current` is the result so far on screen.
   *
   * The scanned pages are read in a step of their own (Stage 7 Part E, decision 14): the worker says
   * how many there are before the first one is read, so the site can say how long the reading may
   * take, and then counts the pages ("Reading pages: N of M"). The bar follows the reading, which is
   * most of the time (Stage 7 Part E follow-up).
   */
  const comparePdf = (oldFile: Chosen, newFile: Chosen, early: { current: Shown | undefined }) => {
    const seen: PagesSeen = {};
    /** Whether the pair has scanned pages to read: the bar follows the reading then. */
    const hasScans = (p: { readonly scans?: { readonly pages: number } }) => p.scans !== undefined && p.scans.pages > 0;
    const onPages = ({ file, page, pages: of }: PagesProgress) => {
      seen[file] = { page, pages: of };
      setPhase((p) => (p.kind === 'comparing'
        // With scanned pages to read, the bar follows the reading and not the reading of the pages.
        ? { ...p, fraction: hasScans(p) ? p.fraction : pagesFraction(seen, p.fraction), reading: MESSAGES.readingPage(page, of, file) } : p));
    };
    const showSoFar = (next: Shown) => {
      onResult(next, early.current);
      early.current = next;
    };
    return comparer.compare({ name: oldFile.input.name, blob: oldFile.file }, { name: newFile.input.name, blob: newFile.file }, {},
      (fraction) => setPhase((p) => (p.kind === 'comparing'
        ? {
          kind: 'comparing', fraction: comparisonFraction(fraction, hasScans(p), p.scans?.pages ?? 0),
          ...(p.scans ? { scans: p.scans } : {}),
        } : p)),
      {
        assetBase: PDFJS_ASSETS, onPages,
        // The reading of the scanned pages (decision 14): the number of them first, then the count.
        onScans: ({ pages }) => setPhase((p) => (p.kind === 'comparing'
          ? { ...p, fraction: pages > 0 ? Math.max(p.fraction, QUICK_SHARE) : p.fraction, scans: { pages } } : p)),
        onScanProgress: ({ done, pages }) => setPhase((p) => (p.kind === 'comparing'
          ? { ...p, fraction: scansFraction(done, pages), scanReading: MESSAGES.readingScans(done, pages) } : p)),
        onEarly: (result, pending) => showSoFar({ ...result, pending }),
        onPictures: (pending) => { if (early.current) showSoFar({ ...early.current, pending }); },
      });
  };

  const compare = async () => {
    let { old: oldFile, new: newFile } = files;
    if (!oldFile || !newFile) return;
    // The page let go of a PDF pair's bytes when it compared them (Stage 10 Part E), so they are read
    // again when the same pair is compared again. The reading is on the page, as it was the first time.
    if (!oldFile.input.bytes.length || !newFile.input.bytes.length) {
      setPhase({ kind: 'reading' });
      // A file that cannot be read any more (it was changed, moved or deleted on the disk in
      // between) says so (Stage 10 Part E2): it is not a damaged file, and the page is not stuck.
      const oldRead = await readChosenOrUnreadable(oldFile.file, 'old');
      if (oldRead === 'unreadable') {
        setPhase({ kind: 'stopped', message: MESSAGES.fileUnreadable, file: 'old' });
        return;
      }
      if ('kind' in oldRead) {
        setPhase({ kind: 'stopped', message: oldRead.message, file: 'old' });
        return;
      }
      const newRead = await readChosenOrUnreadable(newFile.file, 'new');
      if (newRead === 'unreadable') {
        setPhase({ kind: 'stopped', message: MESSAGES.fileUnreadable, file: 'new' });
        return;
      }
      if ('kind' in newRead) {
        setPhase({ kind: 'stopped', message: newRead.message, file: 'new' });
        return;
      }
      setFiles((f) => ({ ...f, old: oldRead, new: newRead }));
      oldFile = oldRead;
      newFile = newRead;
    }
    // The front desk runs first, on the page, so a refused file is never copied to the worker.
    const checked = checkFiles(oldFile.input, newFile.input);
    if (checked.kind === 'refused') {
      setPhase({ kind: 'stopped', message: checked.message, file: checked.file });
      setRefused(true);
      return;
    }
    setPhase({ kind: 'comparing', fraction: 0 });
    const early: { current: Shown | undefined } = { current: undefined };
    // Identical PDFs take the normal path: no page workers, nothing to read page by page (Part C2 round 3).
    const pdfPair = checked.old === 'pdf' && checked.new === 'pdf';
    const identical = pdfPair && sameBytes(oldFile.input.bytes, newFile.input.bytes);
    if (pdfPair && !identical) {
      // The page does not keep the bytes of a PDF pair that is compared page by page (Stage 10 Part E):
      // the comparison worker reads the files themselves, so the page's copy is let go before the
      // comparison starts. It costs no time: the bytes were read when the files were chosen.
      setFiles((f) => ({ ...f, old: withoutBytes(oldFile), new: withoutBytes(newFile) }));
    }
    const outcome = pdfPair && !identical
      ? await comparePdf(oldFile, newFile, early)
      : await comparer.compare(oldFile.input, newFile.input, {},
        // The bar never goes back, and a picture line, once shown, stays until the comparison ends.
        (fraction) => setPhase((p) => (p.kind === 'comparing' ? { ...p, fraction: Math.max(p.fraction, fraction) } : p)),
        {
          // A Word pair's picture step (decision 149 (o)): one step of the bar per pair, between 0.2 and 0.3.
          onWordPictures: ({ done, pairs }) => setPhase((p) => (p.kind === 'comparing'
            ? { kind: 'comparing', fraction: Math.max(p.fraction, Math.min(WORD_PICTURES_FROM + WORD_PICTURES_SHARE, WORD_PICTURES_FROM + (WORD_PICTURES_SHARE * done) / pairs)), reading: MESSAGES.comparingPictures(done, pairs) }
            : p)),
        });
    if (early.current) {
      // The result so far is on screen (Part E): the whole result replaces it. Cancelled means the user left it.
      if (outcome.kind === 'result') onResult(outcome, early.current);
      else if (outcome.kind === 'refused') {
        setRefused(true);
        onStopped?.({ message: outcome.message, file: outcome.file, refused: true }, early.current);
      } else if (outcome.kind === 'failed') onStopped?.({ message: outcome.load ? MESSAGES.partNotLoaded : MESSAGES.unsafe }, early.current);
      return;
    }
    switch (outcome.kind) {
      case 'result':
        setPhase({ kind: 'idle' });
        onResult(outcome);
        return;
      case 'refused':
        setPhase({ kind: 'stopped', message: outcome.message, file: outcome.file });
        // The pair is refused as a whole: the button is off until a file is removed or changed.
        setRefused(true);
        break;
      case 'cancelled':
        setPhase({ kind: 'stopped', message: MESSAGES.cancelled });
        break;
      case 'failed':
        // The engine broke on this pair. Not a section 8 situation; the closest section 8 message.
        // A file of ours that could not be loaded is the network's problem, and not the file's
        // (Stage 10 Part B, decision 186).
        setPhase({ kind: 'stopped', message: outcome.load ? MESSAGES.partNotLoaded : MESSAGES.unsafe });
        break;
    }
    requestAnimationFrame(() => compareButton.current?.focus());
  };

  /**
   * Compares the two pasted texts (Stage 12 Part F).
   *
   * The two texts become two in-memory plain text files, and the comparison is the comparison of
   * two .txt files: the same front desk (checkFiles), the same worker, the same TXT reader. The
   * files are named "...Pasted old text.txt" and "...Pasted new text.txt" so the front desk reads
   * them as text (the ending decides), and the site shows the name without the ending.
   */
  const comparePasted = async () => {
    const oldFile: InputFile = { name: pastedFileName('old'), bytes: oldBytes };
    const newFile: InputFile = { name: pastedFileName('new'), bytes: newBytes };
    // The limit is checked before the comparison starts (IN-5): a text over it is refused with the
    // message of a pasted text over its limit (Stage 12 Part H, the owner's answer 12.22), and the
    // box is flagged the way a file is flagged.
    if (tooBig) {
      setPhase({ kind: 'stopped', message: MESSAGES.pastedTextTooLarge(tooBig.bytes, LIMITS.textBytes), paste: tooBig.side });
      return;
    }
    // The front desk runs first, on the page, so a refused pair is never copied to the worker.
    const checked = checkFiles(oldFile, newFile);
    if (checked.kind === 'refused') {
      setPhase({ kind: 'stopped', message: checked.message, file: checked.file });
      setRefused(true);
      return;
    }
    setPhase({ kind: 'comparing', fraction: 0 });
    const outcome = await comparer.compare(oldFile, newFile, {},
      // The bar never goes back.
      (fraction) => setPhase((p) => (p.kind === 'comparing' ? { ...p, fraction: Math.max(p.fraction, fraction) } : p)));
    switch (outcome.kind) {
      case 'result':
        setPhase({ kind: 'idle' });
        onResult(withPastedNames(outcome));
        return;
      case 'refused':
        setPhase({ kind: 'stopped', message: outcome.message, file: outcome.file });
        setRefused(true);
        break;
      case 'cancelled':
        setPhase({ kind: 'stopped', message: MESSAGES.cancelled });
        break;
      case 'failed':
        // The engine broke on this pair. The same messages the file path uses.
        setPhase({ kind: 'stopped', message: outcome.load ? MESSAGES.partNotLoaded : MESSAGES.unsafe });
        break;
    }
    requestAnimationFrame(() => compareButton.current?.focus());
  };

  const swap = () => {
    setFiles((f) => ({ old: f.new, new: f.old }));
    setPhase({ kind: 'idle' });
  };

  /**
   * Tapping a card opens its groups, or closes it when it is open (the plan's section 9). Only
   * one card is open at a time, so opening one closes the other and its groups.
   */
  const toggleCard = (id: string) => {
    setOpenCard((now) => (now === id ? undefined : id));
    setOpenGroup(undefined);
  };

  /** Tapping a group opens its formats, or closes them when they are open. */
  const toggleGroup = (id: string) => {
    setOpenGroup((now) => (now === id ? undefined : id));
  };

  const box = (side: Side) => (
    <UploadBox side={side} chosen={files[side]} disabled={busy} flagged={flagged(side)}
      onChoose={(file) => void choose(side, file)}
      onClear={() => { setFiles((f) => ({ ...f, [side]: undefined })); setPhase({ kind: 'idle' }); }} />
  );

  const flagged = (side: Side) => phase.kind === 'stopped' && (phase.file === side || phase.file === 'both');

  /** The box of a pasted text that is over the limit (Stage 12 Part F): flagged, like a refused file. */
  const pasteFlagged = (side: Side) => phase.kind === 'stopped' && phase.paste === side;

  return (
    <main className="home" id="main">
      <h1>Compare your files</h1>
      <p className="lead">Upload an old version and a new version to see exactly what changed.</p>

      <div className="uploads">
        {box('old')}
        {/* IN-8: exchanges the old and new file. Needs at least one file to do anything. */}
        <button type="button" className="swap-button" onClick={swap}
          disabled={busy || (files.old === undefined && files.new === undefined)}
          aria-label="Swap old and new files" title="Swap old and new files">
          <SwapIcon /> <span>Swap</span>
        </button>
        {box('new')}
      </div>

      {/* The "Paste text instead" disclosure (Stage 12 Part F, the owner's answer of 2026-11-24,
          question 12.6): a small disclosure under the two upload boxes, closed by default, so the
          upload boxes stay the first thing on the screen and do not move. It opens the two boxes
          of the old text and the new text, and a button that compares them without any file. */}
      <details className="paste" open={pasted.old.length > 0 || pasted.new.length > 0}>
        <summary className="paste__summary">{MESSAGES.pasteInstead}</summary>
        <div className="paste__body">
          <div className="paste__fields">
            <div className={`paste__field${pasteFlagged('old') ? ' paste__field--flagged' : ''}`}>
              <label className="paste__label" htmlFor="paste-old">{MESSAGES.pasteOldLabel}</label>
              <textarea id="paste-old" className="paste__box" rows={8} spellCheck={false}
                value={pasted.old} onChange={(e) => changePasted('old', e.target.value)}
                onFocus={(e) => showTheBox(e.currentTarget)} />
            </div>
            <div className={`paste__field${pasteFlagged('new') ? ' paste__field--flagged' : ''}`}>
              <label className="paste__label" htmlFor="paste-new">{MESSAGES.pasteNewLabel}</label>
              <textarea id="paste-new" className="paste__box" rows={8} spellCheck={false}
                value={pasted.new} onChange={(e) => changePasted('new', e.target.value)}
                onFocus={(e) => showTheBox(e.currentTarget)} />
            </div>
          </div>
          {/* The button does nothing until both boxes hold at least one character, and it is off
              while a text is over the limit: the disabled attribute is what a screen reader hears
              (IN-7, the same rule as the Compare Files button). */}
          <button type="button" className="compare-button paste__button" disabled={!pasteReady}
            onClick={() => void comparePasted()}>
            <SwapIcon /> {MESSAGES.pasteCompare}
          </button>
        </div>
      </details>

      {/* UI-6: a plain indicator while a chosen file is read. */}
      {phase.kind === 'reading' && <p className="message" role="status">Reading file…</p>}

      {phase.kind === 'stopped' && (
        <p className={`message${phase.message === MESSAGES.cancelled ? '' : ' message--error'}`} role="alert">
          {phase.message}
        </p>
      )}

      {phase.kind === 'comparing' ? (
        <div className="progress">
          {/* Stage 7 Part E, decision 14: how long the reading of the scanned pages may take, said before it starts. */}
          {phase.scans && phase.scans.pages > 0 && <p className="progress__notice" role="status">{MESSAGES.readingMayTake(phase.scans.pages)}</p>}
          <div className="progress__row">
            <span id="progress-label">{phase.scanReading ?? phase.reading ?? 'Comparing your files…'}</span>
            <span aria-hidden="true">{Math.round(phase.fraction * 100)}%</span>
          </div>
          <div className="progress__track" role="progressbar" aria-labelledby="progress-label"
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(phase.fraction * 100)}>
            <div className="progress__fill" style={{ width: `${phase.fraction * 100}%` }} />
          </div>
          <button type="button" className="pill" onClick={() => comparer.cancel()}>Cancel</button>
          <p className="device-note"><ShieldIcon /> Processed on your device</p>
        </div>
      ) : (
        // IN-7: only active once both files are chosen.
        <button ref={compareButton} type="button" className="compare-button" disabled={!ready} onClick={() => void compare()}>
          <SwapIcon /> Compare Files
        </button>
      )}

      <FormatCards openCard={openCard} openGroup={openGroup} onCard={toggleCard} onGroup={toggleGroup} />

      <p className="tagline">Fast. Private. Works with documents, text and code, images and SVG.</p>

      {/* The About section (Stage 11 Part C, decision 199): what DiffDoc does, what it costs,
          and the Known limits in plain words. Stage 11 Part B (decision 198): the lines are
          under four headings, each one a native <details>, closed by default, so the phone shows
          four short lines and every limit is one click away. */}
      <section className="about" id="about" aria-labelledby="about-title">
        <h2 id="about-title">{MESSAGES.aboutTitle}</h2>
        <h3>{MESSAGES.aboutWhatHeading}</h3>
        <p>{MESSAGES.aboutWhat}</p>
        <p>{MESSAGES.aboutFormats}</p>
        <h3>{MESSAGES.aboutCostHeading}</h3>
        <p>{MESSAGES.aboutCost}</p>
        <h3>{MESSAGES.knownLimitsHeading}</h3>
        {MESSAGES.knownLimitGroups.map((group) => (
          <details key={group.heading} className="about__group">
            <summary className="about__heading">{group.heading}</summary>
            <ul className="about__list">
              {group.lines.map((limit) => <li key={limit}>{limit}</li>)}
            </ul>
          </details>
        ))}
      </section>

      {/* The Privacy section (Stage 11 Part C, decision 199): the promise in plain words, the
          "How to check this yourself" text word for word, the tools the site loads from its own
          site with the licences served beside them, and the one line about the internet. There
          is no promise here about working offline: there is no offline cache in V1. */}
      <section className="privacy" id="privacy" aria-labelledby="privacy-title">
        <h2 id="privacy-title">{MESSAGES.privacyTitle}</h2>
        <p className="privacy__lead">{MESSAGES.privacyPromise}</p>
        <p className="privacy__check">{MESSAGES.howToCheckYourself}</p>
        <h3>{MESSAGES.privacyToolsHeading}</h3>
        <p>{MESSAGES.privacyToolsLead}</p>
        <ul className="privacy__tools">
          {MESSAGES.loadedTools.map((tool) => (
            <li key={tool.name}>
              <p className="privacy__tool"><strong>{tool.name}</strong></p>
              <p>{tool.why}</p>
              <p className="privacy__licences">
                {MESSAGES.privacyLicences}{' '}
                {tool.licences.map((licence, i) => (
                  <span key={licence.path}>
                    {i > 0 && ', '}
                    <a href={`${import.meta.env.BASE_URL}${licence.path}`} target="_blank" rel="noreferrer">{licence.label}</a>
                  </span>
                ))}
              </p>
            </li>
          ))}
        </ul>
        <p className="privacy__internet">{MESSAGES.privacyInternet}</p>
      </section>
    </main>
  );
}
