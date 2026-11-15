// The source view of an SVG pair (Stage 6 Part K2, VIEW-11, SPEC decision 154): the two
// files' elements, one per line, with the changed ones marked.
//
// Section 2's rule: the old wording struck through in red on the old side, the new wording
// highlighted in green on the new side. Yellow is never painted over the text. The attribute
// that changed is marked on its own, so the rest of the element stays plain.

import type { CSSProperties, ReactNode } from 'react';
import { MESSAGES, type FileDetails, type SvgSourceLine, type SvgSourceView } from '@diffdoc/engine';
import { FileIcon } from './icons.tsx';
import { Highlight, Words } from './words.tsx';
import { svgRowId } from './svgViews.ts';
import { formatSize } from './comparer.ts';

/** One element of one file, as one line of the source view. */
function Line({ line, side, current }: { line: SvgSourceLine; side: 'old' | 'new'; current: number | undefined }) {
  const isCurrent = current !== undefined && line.changes.includes(current);
  // The attribute that changed (a style declaration changes the style attribute).
  const changedNames = new Set((line.changed ?? []).map((p) => (p.kind === 'style' ? 'style' : p.name)));
  const attribute = (a: { readonly name: string; readonly value: string }) => {
    const text = ` ${a.name}="${a.value}"`;
    if (!changedNames.has(a.name)) return <span key={a.name}><Highlight text={text} /></span>;
    return side === 'old'
      ? <del key={a.name} className="del"><Highlight text={text} /></del>
      : <ins key={a.name} className="ins"><Highlight text={text} /></ins>;
  };
  const tag = (
    <span className="svg-source__tag">
      <span className="svg-source__name"><Highlight text={`<${line.name}`} /></span>
      {line.attributes.map(attribute)}
      <span className="svg-source__name">{line.empty ? '/>' : '>'}</span>
    </span>
  );
  const text = line.text === undefined ? null
    : line.words ? <span className="svg-source__text"> <Words words={line.words} side={side} /></span>
      : <span className="svg-source__text"> <Highlight text={line.text} /></span>;
  // An element that is gone, added or moved is marked as a whole.
  const whole = line.mark === 'removed' || line.mark === 'added' || line.mark === 'movedFrom' || line.mark === 'movedTo';
  let body: ReactNode = <>{tag}{text}</>;
  if (whole) body = side === 'old' ? <del className="del">{body}</del> : <ins className="ins">{body}</ins>;
  const moved = line.otherPlace === undefined ? null
    : <span className="svg-source__moved">{side === 'old' ? MESSAGES.svgMovedTo(line.otherPlace) : MESSAGES.svgMovedFrom(line.otherPlace)}</span>;
  return (
    <div className={`svg-source__line${isCurrent ? ' svg-source__line--current' : ''}`}
      style={{ '--svg-indent': `${line.depth * 14}px` } as CSSProperties}>
      {moved}
      <span className="svg-source__code">{body}</span>
    </div>
  );
}

/**
 * The source view: the two files side by side, each element on a line of its own, with the
 * changed elements marked. The rows are the elements of both files, lined up.
 */
export function SvgSourceView({ source, current, details }: {
  source: SvgSourceView; current: number | undefined; details: { readonly old: FileDetails; readonly new: FileDetails };
}) {
  return (
    <div className="svg-source">
      <div className="sbs__row sbs__heads">
        <div className="pane-head">
          <span className="badge badge--red"><FileIcon /></span>
          <div><p className="pane-head__title pane-head__title--old">Old Version</p><p className="pane-head__file">{details.old.name} • {formatSize(details.old.sizeBytes)}</p></div>
        </div>
        <div className="pane-head">
          <span className="badge badge--green"><FileIcon /></span>
          <div><p className="pane-head__title pane-head__title--new">New Version</p><p className="pane-head__file">{details.new.name} • {formatSize(details.new.sizeBytes)}</p></div>
        </div>
      </div>
      {source.rows.map((row, k) => (
        <div key={k} id={svgRowId(k)} className="sbs__row svg-source__row">
          <div className="sbs__cell">{row.kind !== 'new' && <Line line={row.old} side="old" current={current} />}</div>
          <div className="sbs__cell">{row.kind !== 'old' && <Line line={row.new} side="new" current={current} />}</div>
        </div>
      ))}
    </div>
  );
}
