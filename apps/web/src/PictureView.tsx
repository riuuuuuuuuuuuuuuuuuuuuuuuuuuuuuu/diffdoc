// The picture views (Stage 5 Part F1, VIEW-5, VIEW-14): two picture sources, a move that lines the old one up
// with the new one, and a list of numbered boxes. Nothing here knows about image files, so Stage 6 can hand
// it PDF pages and SVG drawings. Each picture is drawn at its own size inside a stage that one CSS matrix
// places in the pane (pictureGeometry.ts), so the browser keeps the pixels on the GPU and the boxes move with
// the picture.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { Box, FileDetails, PictureMove, Size } from '@diffdoc/engine';
import { formatSize } from './comparer.ts';
import { FileIcon } from './icons.tsx';
import { fitView, sceneBounds, sideMatrix, sideScale, type Pane, type Side, type View } from './pictureGeometry.ts';

/** One picture to show: its real size and where to load it from (a blob URL of the user's own file). */
export interface PictureSource { readonly name: string; readonly size: Size; readonly url: string }

/** A numbered box on one side. `id` is the index of its change card. */
export interface PictureBox { readonly id: number; readonly number: number; readonly type: 'Added' | 'Removed' | 'Modified'; readonly side: Side; readonly box: Box }

/** SPEC section 2: the type as a symbol as well as a colour. */
const SYMBOL = { Added: '+', Removed: '−', Modified: '~' } as const;

/** The pane size is measured, so fit to pane follows the window. jsdom has no layout: it gets a fixed size. */
function usePaneSize(ref: { current: HTMLElement | null }): Pane {
  const [pane, setPane] = useState<Pane>({ width: 400, height: 300 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) setPane({ width: r.width, height: r.height }); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return pane;
}

/** The window's height: the panes never grow past most of it. */
function useWindowHeight(): number {
  const [height, setHeight] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setHeight(window.innerHeight);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return height;
}

function Stage({ source, side, view, move, boxes, current }: {
  source: PictureSource; side: Side; view: View; move: PictureMove; boxes: readonly PictureBox[]; current: number | undefined;
}) {
  const title = side === 'old' ? 'Old' : 'New';
  // Borders and labels keep their screen size however far the picture is zoomed.
  const style = {
    width: source.size.width, height: source.size.height, transform: sideMatrix(view, side, move),
    '--inv': 1 / sideScale(view, side, move),
  } as CSSProperties;
  return (
    <div className="pv__stage" style={style}>
      <img src={source.url} alt={`${title} version: ${source.name}`} width={source.size.width} height={source.size.height} draggable={false} />
      {boxes.map((b) => (
        <div key={b.id} className={`pic-box pic-box--${b.type.toLowerCase()}${current === b.id ? ' pic-box--current' : ''}`}
          style={{ left: b.box.x, top: b.box.y, width: b.box.width, height: b.box.height }} aria-label={`Area ${b.number}, ${b.type.toLowerCase()}`}>
          <span className="pic-box__number" aria-hidden="true">{b.number} {SYMBOL[b.type]}</span>
        </div>
      ))}
    </div>
  );
}

export function PictureSideBySide({ old, current: newer, move, boxes, details, selected }: {
  old: PictureSource; current: PictureSource; move: PictureMove; boxes: readonly PictureBox[];
  details: { readonly old: FileDetails; readonly new: FileDetails }; selected: number | undefined;
}) {
  const firstPane = useRef<HTMLDivElement>(null);
  const pane = usePaneSize(firstPane);
  const windowHeight = useWindowHeight();
  const scene = sceneBounds(old.size, newer.size, move);
  // The panes are as tall as the scene needs at their width, within a part of the window.
  const height = Math.round(Math.min(Math.max(pane.width * (scene.height / scene.width), 180), Math.max(240, windowHeight * 0.7)));
  const view = fitView(scene, { width: pane.width, height });
  return (
    <div className="pv">
      <div className="sbs__row sbs__heads">
        {([['old', old, details.old], ['new', newer, details.new]] as const).map(([side, source, d]) => (
          <div key={side} className="pane-head">
            <span className={`badge badge--${side === 'old' ? 'red' : 'green'}`}><FileIcon /></span>
            <div>
              <p className={`pane-head__title pane-head__title--${side}`}>{side === 'old' ? 'Old Version' : 'New Version'}</p>
              <p className="pane-head__file">{source.name} • {formatSize(d.sizeBytes)}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="sbs__row pv__panes" style={{ height }}>
        {([['old', old], ['new', newer]] as const).map(([side, source]) => (
          <div key={side} className="pv__pane" ref={side === 'old' ? firstPane : undefined}>
            <Stage source={source} side={side} view={view} move={move} boxes={boxes.filter((b) => b.side === side)} current={selected} />
          </div>
        ))}
      </div>
    </div>
  );
}
