// The export model (Stage 9 Part B, plan decisions 1, 4 and 11): one plain object, made from the
// result on screen and the screen's own state (the list order, the filters, the search, the
// switches and their hidden counts, the slider and its hidden count) and the clock. Every export
// (JSON, HTML, PNG, the PDF report) is drawn from it, so they cannot disagree with each other or
// with the screen. The JSON export is this object as it is (decision 4: the field order is the
// order of the object).
//
// What an export holds is what the list shows (EXP-7, decision 1): the changes the filters and the
// search leave, in list order (a group's cards together), the summary with the full totals, as on
// screen, and the "Left out of this export" block at the top.
import {
  MESSAGES, formatLocation, summarize, summaryLine,
  type ChangeCard, type CompareOptions, type ComparisonResult, type ContentType, type FileDetails, type HiddenCounts, type Location, type Switch,
} from '@diffdoc/engine';
import { SYMBOL, detailLine, groupWords, unsureLine, whereLine } from '../cardText.ts';

type ChangeType = ChangeCard['type'];

/** What the screen hands the export: the result on screen and the state the list is drawn from. */
export interface ExportInput {
  /** The result on screen (after the switches and the slider). */
  readonly result: ComparisonResult;
  /** The cards the list shows, in list order: the changes the filters and the search leave (decisions 173, 177, 178). */
  readonly order: readonly number[];
  /** The filters that are off (decision 173): change types, and content types this result has. */
  readonly filters: { readonly types: readonly ChangeType[]; readonly contents: readonly ContentType[] };
  /** The search text, trimmed; empty when there is none (decision 177). */
  readonly query: string;
  /** The switches this format has, those that are on, and their hidden counts (decisions 170, 171). */
  readonly switches: { readonly available: readonly Switch[]; readonly on: readonly Switch[]; readonly hidden: HiddenCounts };
  /** An image result's slider (decisions 113, 172): its cut-off, the default cut-off, and what it hides. */
  readonly slider?: { readonly cutoff: number; readonly defaultCutoff: number; readonly hidden: number } | undefined;
  /** When the export is made, and when the result on screen was made (plan decision 14 (a)). */
  readonly exportedAt: Date;
  readonly comparedAt: Date;
  /**
   * The local time's offset from UTC, in minutes east (UTC+01:00 is 60). The screen passes the
   * browser's own; a test passes a fixed one, so a golden file does not depend on the machine.
   */
  readonly zoneOffsetMinutes?: number;
}

/** A location in the export: its parts, and its written form (SPEC section 5: "the exports carry the full form"). */
export type ExportLocation = Location & { readonly text: string };

/** One change, as the export holds it (decision 4): every field, its markers and its group; an area's box, never its crops. */
export interface ExportChange {
  /** Its place in the export's list, from 1. */
  readonly number: number;
  readonly symbol: string;
  readonly type: ChangeType;
  readonly label: ChangeCard['label'];
  readonly location: ExportLocation;
  /** The location line as the list writes it: a move's old place first, "(runs throughout)". */
  readonly where: string;
  readonly oldLocation?: ExportLocation;
  readonly contentType: ContentType;
  readonly oldValue?: string;
  readonly newValue?: string;
  readonly significance: ChangeCard['significance'];
  readonly group?: string;
  readonly markers: readonly string[];
  /** The "Unsure" line (decision 155 (b)), on a card marked "Unsure". */
  readonly unsure?: string;
  /** The detail line the list shows under the location (a Style, Formatting, Metadata or whole-picture card). */
  readonly detailLine?: string;
  /** The card's own detail (words, cells, properties, an area's box), with no pixels. */
  readonly detail?: unknown;
}

/** A group as the list shows it: one row with its cards (decisions 128 (c), 152 (c), 174). */
export interface ExportGroup {
  readonly id: string;
  /** The row's words: "Text changed · 12 places", "Metadata changed · 3 fields". */
  readonly label: string;
  /** A repeated swap in words: "“Q4” → “Q1”". */
  readonly swap?: string;
  /** The numbers of its cards, in list order; the first is the row's place. */
  readonly members: readonly number[];
}

/** The file details of one side (SPEC 3.11). */
export type ExportFile = FileDetails;

/** The whole export (decision 4), in the order of the JSON file. */
export interface ExportModel {
  readonly format: 'diffdoc-result';
  readonly version: 1;
  readonly files: { readonly old: ExportFile; readonly new: ExportFile };
  /** Decision 1: at the top of every export, never at the end. */
  readonly leftOut: { readonly everythingIncluded: boolean; readonly lines: readonly string[] };
  readonly date: { readonly exportedAt: string; readonly comparedAt?: string };
  readonly settings: {
    readonly switches: readonly { readonly option: Switch; readonly name: string; readonly on: boolean }[];
    readonly slider: { readonly cutoff: number; readonly default: number } | null;
    readonly filters: { readonly hiddenTypes: readonly ChangeType[]; readonly hiddenContents: readonly ContentType[] };
    readonly search: string | null;
  };
  /** The full totals, as on screen: the summary never follows a filter (decision 173). */
  readonly summary: { readonly total: number; readonly added: number; readonly removed: number; readonly modified: number; readonly line: string };
  /** How many changes the export holds, of how many: "Showing 12 of 40 changes" while a filter or the search is on. */
  readonly shown: { readonly count: number; readonly of: number; readonly line: string | null };
  readonly hidden: {
    readonly switches: readonly { readonly option: Switch; readonly name: string; readonly count: number }[];
    readonly slider: number | null;
  };
  readonly notices: readonly string[];
  readonly notCompared: readonly string[];
  readonly changes: readonly ExportChange[];
  readonly groups: readonly ExportGroup[];
}

const pad = (n: number, width = 2) => String(Math.abs(n)).padStart(width, '0');

/** The local date and time of `at` at `offset` minutes east of UTC, as parts. */
function localParts(at: Date, offset: number) {
  const local = new Date(at.getTime() + offset * 60_000);
  return {
    date: `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}`,
    minute: `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`,
    second: pad(local.getUTCSeconds()),
    zone: `${offset < 0 ? '-' : '+'}${pad(Math.trunc(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`,
  };
}

/** "2026-11-15T21:42:07+01:00": local time with the UTC offset (plan decision 14 (a)). */
export function isoLocal(at: Date, offset: number): string {
  const p = localParts(at, offset);
  return `${p.date}T${p.minute}:${p.second}${p.zone}`;
}

/** "2026-11-15 21:42 (UTC+01:00)": the same time for a reader. */
export function readableLocal(at: Date, offset: number): string {
  const p = localParts(at, offset);
  return `${p.date} ${p.minute} (UTC${p.zone})`;
}

/** The local date of `at`, for the file name: "2026-11-15". */
export const localDate = (at: Date, offset: number): string => localParts(at, offset).date;

/** The browser's offset from UTC for `at`, minutes east. */
export const zoneOffsetOf = (at: Date): number => -at.getTimezoneOffset();

/** A location with its written form. */
const located = (location: Location): ExportLocation => ({ ...location, text: formatLocation(location) });

/** A card's detail with no pixels: an area keeps its box and loses its crops (decision 4). */
function detailOf(card: ChangeCard): unknown {
  if (!('detail' in card) || card.detail === undefined) return undefined;
  const detail = card.detail as Record<string, unknown>;
  if ('crops' in detail) {
    const { crops: _crops, ...rest } = detail;
    return rest;
  }
  return detail;
}

/** One card as the export holds it; the fields that do not apply are left out. */
function exportChange(card: ChangeCard, number: number): ExportChange {
  const markers = card.markers ?? [];
  const unsure = unsureLine(markers);
  const detailText = detailLine(card);
  const detail = detailOf(card);
  return {
    number,
    symbol: SYMBOL[card.type],
    type: card.type,
    label: card.label,
    location: located(card.location),
    where: whereLine(card),
    ...(card.oldLocation ? { oldLocation: located(card.oldLocation) } : {}),
    contentType: card.contentType,
    ...(card.oldValue !== undefined ? { oldValue: card.oldValue } : {}),
    ...(card.newValue !== undefined ? { newValue: card.newValue } : {}),
    significance: card.significance,
    ...(card.group !== undefined ? { group: card.group } : {}),
    markers: [...markers],
    ...(unsure ? { unsure } : {}),
    ...(detailText ? { detailLine: detailText } : {}),
    ...(detail !== undefined ? { detail } : {}),
  };
}

/**
 * The groups as the list shows them: a group whose cards the export holds two or more of is one row
 * (a group with one card left is a card of its own, decision 173 (h)). The order is the list's.
 */
function exportGroups(changes: readonly ChangeCard[], order: readonly number[], options: CompareOptions): ExportGroup[] {
  const members = new Map<string, number[]>();
  for (const k of order) {
    const group = changes[k]!.group;
    if (group === undefined) continue;
    const list = members.get(group);
    if (list) list.push(k); else members.set(group, [k]);
  }
  const numberOf = new Map(order.map((k, i) => [k, i + 1]));
  const out: ExportGroup[] = [];
  for (const [id, ks] of members) {
    if (ks.length < 2) continue;
    const words = groupWords(changes, ks, options);
    out.push({ id, label: words.label, ...(words.swap ? { swap: words.swap } : {}), members: ks.map((k) => numberOf.get(k)!) });
  }
  return out.sort((a, b) => a.members[0]! - b.members[0]!);
}

/** Whether the export holds a Metadata changed card with location data (plan decision 9, decision 14 (b)). */
export function holdsGps(changes: readonly ChangeCard[], order: readonly number[]): boolean {
  return order.some((k) => {
    const card = changes[k];
    return card?.label === 'Metadata changed' && card.detail.property === 'GPS position';
  });
}

/** The percent of a cut-off, as the slider says it ("Ignores colour differences under 12%"). */
export const cutoffPercent = (cutoff: number) => Math.round(cutoff * 100);

/**
 * The "Left out of this export" block (decision 1): each filter that is on, the search text, each
 * switch that is on with its hidden count, the slider cut-off with its hidden count. With nothing
 * left out it says "Every change is included." The PNG adds its cut-off line (decision 6, Part D).
 */
export function leftOutLines(input: ExportInput, extra: readonly string[] = []): { everythingIncluded: boolean; lines: string[] } {
  const lines: string[] = [];
  for (const type of input.filters.types) lines.push(MESSAGES.leftOutType(type));
  for (const type of input.filters.contents) lines.push(MESSAGES.leftOutContent(type));
  if (input.query) lines.push(MESSAGES.leftOutSearch(input.query));
  for (const name of input.switches.available) {
    if (!input.switches.on.includes(name)) continue;
    const count = input.switches.hidden[name];
    lines.push(MESSAGES.leftOutSwitch(MESSAGES.switchName[name], count ?? 0));
  }
  const slider = input.slider;
  if (slider && cutoffPercent(slider.cutoff) !== cutoffPercent(slider.defaultCutoff)) {
    lines.push(MESSAGES.leftOutSensitivity(cutoffPercent(slider.cutoff), slider.hidden));
  }
  lines.push(...extra);
  return lines.length ? { everythingIncluded: false, lines } : { everythingIncluded: true, lines: [MESSAGES.everyChangeIncluded] };
}

/**
 * The notices as on screen: when a switch or the slider hides every change, the engine's "No
 * differences found." would be false, and the screen says what is really the case (decision 172 (i)).
 */
function noticesOf(input: ExportInput): string[] {
  const { result } = input;
  const hiddenSomething = (input.slider?.hidden ?? 0) > 0 || input.switches.on.some((s) => (input.switches.hidden[s] ?? 0) > 0);
  if (result.changes.length > 0 || !hiddenSomething) return [...result.notices];
  const instead = input.slider ? MESSAGES.noChangesAtSensitivity : MESSAGES.noChangesWithSwitches;
  return result.notices.map((m) => (m === MESSAGES.noDifferences ? instead : m));
}

/** The export model of the result on screen (decisions 1 and 4). */
export function exportModel(input: ExportInput, extraLeftOut: readonly string[] = []): ExportModel {
  const { result, order } = input;
  const offset = input.zoneOffsetMinutes ?? zoneOffsetOf(input.exportedAt);
  const exportedAt = isoLocal(input.exportedAt, offset);
  const comparedAt = isoLocal(input.comparedAt, offset);
  const summary = summarize(result.changes);
  const filterOn = input.filters.types.length > 0 || input.filters.contents.length > 0 || input.query !== '';
  const options = Object.fromEntries(input.switches.on.map((s) => [s, true])) as CompareOptions;
  const changes = order.map((k, i) => exportChange(result.changes[k]!, i + 1));
  return {
    format: 'diffdoc-result',
    version: 1,
    files: { old: result.fileDetails.old, new: result.fileDetails.new },
    leftOut: leftOutLines(input, extraLeftOut),
    // Plan decision 14 (a): "Compared at" only when the comparison was made at another time (to the minute).
    date: readableLocal(input.exportedAt, offset) === readableLocal(input.comparedAt, offset) ? { exportedAt } : { exportedAt, comparedAt },
    settings: {
      switches: input.switches.available.map((option) => ({ option, name: MESSAGES.switchName[option], on: input.switches.on.includes(option) })),
      slider: input.slider ? { cutoff: input.slider.cutoff, default: input.slider.defaultCutoff } : null,
      filters: { hiddenTypes: [...input.filters.types], hiddenContents: [...input.filters.contents] },
      search: input.query || null,
    },
    summary: { ...summary, line: summaryLine(summary) },
    shown: { count: order.length, of: result.changes.length, line: filterOn ? MESSAGES.showingChanges(order.length, result.changes.length) : null },
    hidden: {
      switches: input.switches.on.filter((s) => input.switches.hidden[s] !== undefined)
        .map((option) => ({ option, name: MESSAGES.switchName[option], count: input.switches.hidden[option]! })),
      slider: input.slider ? input.slider.hidden : null,
    },
    notices: noticesOf(input),
    notCompared: [...(result.notCompared ?? [])],
    changes,
    groups: exportGroups(result.changes, order, options),
  };
}
