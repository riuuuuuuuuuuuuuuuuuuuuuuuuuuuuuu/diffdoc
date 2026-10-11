// The results screen from docs/mockup.jpg, with what SPEC section 12 adds to
// it for Stage 3: the change list (RES-2), previous and next (NAV-1 to NAV-3),
// the "no differences found" state (RES-5) and "Processed on your device"
// (PRV-4). Everything shown comes from the engine: the cards, the summary
// wording and the document view.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  MESSAGES, formatLocation, summarize, summaryLine,
  type ChangeCard, type RunOutcome, type ViewParagraph, type ViewRow, type WordPart,
} from '@diffdoc/engine';
import { formatSize } from './comparer.ts';
import { ArrowLeftIcon, CheckIcon, ChevronDownIcon, ChevronUpIcon, ColumnsIcon, FileIcon, RedlineIcon, ShieldIcon } from './icons.tsx';

export type Shown = Extract<RunOutcome, { kind: 'result' }>;

type Tab = 'side' | 'redline';
const TABS: { id: Tab; name: string; icon: ReactNode }[] = [
  { id: 'side', name: 'Side by Side', icon: <ColumnsIcon /> },
  { id: 'redline', name: 'Redline', icon: <RedlineIcon /> },
];

/** SPEC section 2: the type as a symbol as well as a colour. */
const SYMBOL: Record<ChangeCard['type'], string> = { Added: '+', Removed: '−', Modified: '~' };

/** The on-screen short form (SPEC section 5). A move shows both linked places (locked decision 1). */
function where(card: ChangeCard): string {
  const at = formatLocation(card.location);
  return card.oldLocation ? `${formatLocation(card.oldLocation)} → ${at}` : at;
}

/**
 * What a Style changed or Formatting changed card changed, in words: the
 * wording is the same, so the document view draws no mark for it (3.2).
 */
function explain(card: ChangeCard): string | undefined {
  if (card.label === 'Style changed') return `${card.detail.oldStyle} → ${card.detail.newStyle}`;
  if (card.label === 'Formatting changed') {
    const property = card.detail.property;
    return `${property[0]!.toUpperCase()}${property.slice(1)} changed: “${card.detail.text}”`;
  }
  return undefined;
}

/** The id of the paragraph a card jumps to: the old file for a removal, the new file otherwise. */
function targetId(card: ChangeCard): string | undefined {
  if (card.location.kind !== 'line') return undefined;
  return `${card.type === 'Removed' ? 'old' : 'new'}-${card.location.line}`;
}

const lineName = (line: number) => formatLocation({ kind: 'line', line });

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

/** One paragraph's words. Old side: same and removed words; new side: same and added; both: all. */
function Words({ words, side }: { words: readonly WordPart[]; side: 'old' | 'new' | 'both' }) {
  return (
    <>
      {words.map((w, k) => {
        if (w.op === 'same') return <span key={k}>{w.text}</span>;
        if (side === (w.op === 'removed' ? 'new' : 'old')) return null;
        // Mark the words only, not the spaces around them.
        const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(w.text) ?? ['', '', w.text, ''];
        const marked = w.op === 'removed' ? <del className="del">{core}</del> : <ins className="ins">{core}</ins>;
        return <span key={k}>{lead}{core ? marked : null}{trail}</span>;
      })}
    </>
  );
}

/** A paragraph's line number. In redline, a paragraph only the old file has says so in words. */
function LineNumber({ line, old = false }: { line: number; old?: boolean }) {
  return old
    ? <span className="para__line para__line--old" aria-hidden="true">old line {line}</span>
    : <span className="para__line" aria-hidden="true">{line}</span>;
}

function Paragraph({ p, side, current, oldLine = false }: {
  p: ViewParagraph; side: 'old' | 'new'; current: number | undefined; oldLine?: boolean;
}) {
  let body: ReactNode = p.text;
  let tag: string | undefined;
  switch (p.mark) {
    case 'removed': body = <del className="del">{p.text}</del>; break;
    case 'added': body = <ins className="ins">{p.text}</ins>; break;
    case 'changed': body = <Words words={p.words ?? []} side={side} />; break;
    case 'movedFrom':
      tag = `Moved to ${lineName(p.otherLine ?? 0)}`;
      body = <del className="del del--moved">{p.words ? <Words words={p.words} side="old" /> : p.text}</del>;
      break;
    case 'movedTo':
      tag = `Moved from ${lineName(p.otherLine ?? 0)}`;
      body = <ins className="ins ins--moved">{p.words ? <Words words={p.words} side="new" /> : p.text}</ins>;
      break;
    case 'same': break;
  }
  const isCurrent = current !== undefined && p.changes.includes(current);
  return (
    <div id={`${side}-${p.line}`} className={`para${isCurrent ? ' para--current' : ''}`}>
      <LineNumber line={p.line} old={oldLine} />
      <div className="para__text">
        {tag && <span className="para__tag">{tag}</span>}
        {body}
      </div>
    </div>
  );
}

/** Redline: a Text changed paragraph drawn once, with every word in place. */
function RedlineParagraph({ p, current }: { p: ViewParagraph; current: number | undefined }) {
  if (p.mark !== 'changed') return <Paragraph p={p} side="new" current={current} />;
  const isCurrent = current !== undefined && p.changes.includes(current);
  return (
    <div id={`new-${p.line}`} className={`para${isCurrent ? ' para--current' : ''}`}>
      <LineNumber line={p.line} />
      <div className="para__text"><Words words={p.words ?? []} side="both" /></div>
    </div>
  );
}

function SideBySide({ rows, current, shown }: { rows: readonly ViewRow[]; current: number | undefined; shown: Shown }) {
  const { old: o, new: n } = shown.fileDetails;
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
      {rows.map((row) => (
        <div key={`${row.kind === 'new' ? '' : row.old.line}-${row.kind === 'old' ? '' : row.new.line}`} className="sbs__row">
          <div className="sbs__cell">{row.kind === 'new' ? null : <Paragraph p={row.old} side="old" current={current} />}</div>
          <div className="sbs__cell">{row.kind === 'old' ? null : <Paragraph p={row.new} side="new" current={current} />}</div>
        </div>
      ))}
    </div>
  );
}

function Redline({ rows, current }: { rows: readonly ViewRow[]; current: number | undefined }) {
  // VIEW-2: one column, in row order. An edit shows once, with every word in place. Line numbers are
  // the new file's; a paragraph only the old file has is labelled "old line N".
  return (
    <div className="redline">
      {rows.map((row) => row.kind === 'old'
        ? <Paragraph key={`o${row.old.line}`} p={row.old} side="old" current={current} oldLine />
        : <RedlineParagraph key={`n${row.new.line}`} p={row.new} current={current} />)}
    </div>
  );
}

export function Result({ shown, onBack }: { shown: Shown; onBack: () => void }) {
  const { changes } = shown;
  const [tab, setTab] = useState<Tab>('side');
  const [current, setCurrent] = useState<number | undefined>(undefined);
  const list = useRef<HTMLOListElement>(null);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ side: null, redline: null });
  const heading = useRef<HTMLHeadingElement>(null);

  // The screen changed under a keyboard or screen reader user: start them at the top.
  useEffect(() => heading.current?.focus(), []);

  const go = (index: number) => setCurrent(Math.max(0, Math.min(changes.length - 1, index)));
  const previous = () => go(current === undefined ? 0 : current - 1);
  const next = () => go(current === undefined ? 0 : current + 1);

  // NAV-1: jump to the change in whichever view is open.
  useEffect(() => {
    if (current === undefined) return;
    const card = changes[current];
    const id = card && targetId(card);
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (id) document.getElementById(id)?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' });
    list.current?.children[current]?.scrollIntoView({ block: 'nearest' });
  }, [current, tab, changes]);

  // NAV-3: N for next, P for previous, unless the user is typing or using another shortcut.
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement;
      if (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); next(); }
      else if (e.key === 'p' || e.key === 'P') { e.preventDefault(); previous(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault();
    const nextTab: Tab = e.key === 'Home' ? 'side' : e.key === 'End' ? 'redline' : tab === 'side' ? 'redline' : 'side';
    setTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  const notices = shown.notices.filter((m) => changes.length > 0 || (m !== MESSAGES.identical && m !== MESSAGES.noDifferences));

  return (
    <main className="results" id="main">
      <div className="results__head">
        <button type="button" className="icon-button" onClick={onBack} aria-label="Back to your files"><ArrowLeftIcon /></button>
        <div className="results__title">
          <h1 ref={heading} tabIndex={-1}>{shown.fileDetails.new.name}</h1>
          {changes.length > 0 && <Summary changes={changes} />}
        </div>
        <p className="device-note"><ShieldIcon /> Processed on your device</p>
      </div>

      {notices.map((m) => <p key={m} className="message" role="status">{m}</p>)}

      {changes.length === 0 ? (
        // RES-5. The engine says which: identical bytes, or no differences.
        <section className="nothing" role="status">
          <span className="nothing__icon"><CheckIcon /></span>
          <h2>{shown.notices[0] ?? MESSAGES.noDifferences}</h2>
          <p>{shown.fileDetails.old.name} • {shown.fileDetails.new.name}</p>
        </section>
      ) : (
        <div className="results__body">
          <aside className="changes" aria-labelledby="changes-title">
            <h2 id="changes-title">Changes</h2>
            <ol ref={list} className="changes__list">
              {changes.map((card, k) => (
                <li key={k}>
                  <button type="button" className={`change${current === k ? ' change--current' : ''}`}
                    aria-current={current === k ? 'true' : undefined} onClick={() => go(k)}>
                    <span className={`symbol symbol--${card.type.toLowerCase()}`} aria-hidden="true">{SYMBOL[card.type]}</span>
                    <span className="visually-hidden">{card.type}: </span>
                    <span className="change__label">{card.label}</span>
                    <span className="change__where">{where(card)}</span>
                    {explain(card) && <span className="change__detail">{explain(card)}</span>}
                  </button>
                </li>
              ))}
            </ol>
          </aside>

          <section className="viewer" aria-label="Document">
            <div className="tabs" role="tablist" aria-label="Views">
              {TABS.map((t) => (
                <button key={t.id} ref={(el) => { tabRefs.current[t.id] = el; }} type="button" role="tab"
                  id={`tab-${t.id}`} aria-controls="view-panel" aria-selected={tab === t.id} tabIndex={tab === t.id ? 0 : -1}
                  className={`tab${tab === t.id ? ' tab--active' : ''}`} onClick={() => setTab(t.id)} onKeyDown={onTabKey}>
                  {t.icon} {t.name}
                </button>
              ))}
            </div>

            <div className="stepper">
              <button type="button" className="pill" onClick={previous} disabled={current === 0} aria-keyshortcuts="P">
                <ChevronUpIcon /> Previous
              </button>
              <span className="stepper__where" aria-live="polite">
                {current === undefined
                  ? `${changes.length} ${changes.length === 1 ? 'change' : 'changes'}`
                  : `Change ${current + 1} of ${changes.length}`}
              </span>
              <button type="button" className="pill" onClick={next} disabled={current === changes.length - 1} aria-keyshortcuts="N">
                Next <ChevronDownIcon />
              </button>
              <span className="stepper__keys">Keys: <kbd>P</kbd> previous, <kbd>N</kbd> next</span>
            </div>

            <div id="view-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="view">
              {shown.view && (tab === 'side'
                ? <SideBySide rows={shown.view.rows} current={current} shown={shown} />
                : <Redline rows={shown.view.rows} current={current} />)}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
