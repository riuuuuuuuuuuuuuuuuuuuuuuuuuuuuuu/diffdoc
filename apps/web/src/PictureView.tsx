// The picture views (Stage 5 Parts F1 and F2, VIEW-5 to VIEW-9, VIEW-14): two picture sources, a move that lines the old one up
// with the new one, and a list of numbered boxes. Nothing here knows about image files, so Stage 6 can hand
// it PDF pages and SVG drawings. Each picture is drawn at its own size inside a stage that one CSS matrix
// places in the pane (pictureGeometry.ts), so the browser keeps the pixels on the GPU and the boxes move with
// the picture.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { type Box, type FileDetails, type PictureMove, type Raster, type Size } from '@diffdoc/engine';
import { formatSize } from './comparer.ts';
import { ChevronsIcon, FileIcon, MinusIcon, PauseIcon, PlayIcon, PlusIcon, ResetIcon } from './icons.tsx';
import { LABEL_HEIGHT, fitView, sceneBounds, sideMatrix, sideScale, counterpart, movedBounds, paneRect, placeLabels, revealBox, zoomAbout, type Pane, type Side, type View } from './pictureGeometry.ts';

/**
 * One picture to show, at its real size: a blob URL of the user's own file, or, for a file stored with an
 * orientation tag, the upright pixels DiffDoc made from it (browsers differ in how they apply the tag).
 */
export type PictureSource = { readonly name: string; readonly size: Size } & ({ readonly url: string; readonly raster?: undefined } | { readonly raster: Raster; readonly url?: undefined });

/** The upright pixels in a canvas, stretched to the real size when they were reduced. The pixels are let go when it goes (PRV-6). */
function RasterCanvas({ raster, size, label }: { raster: Raster; size: Size; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    // The size is set here, not left to the width attribute: the cleanup below makes the canvas 0 x 0, and React does not
    // set an attribute again when the new raster has the same size.
    el.width = raster.width;
    el.height = raster.height;
    el.getContext('2d')?.putImageData(new ImageData(raster.data as Uint8ClampedArray<ArrayBuffer>, raster.width, raster.height), 0, 0);
    return () => { if (el) { el.width = 0; el.height = 0; } };
  }, [raster]);
  return <canvas ref={canvas} width={raster.width} height={raster.height} style={{ width: size.width, height: size.height }} role="img" aria-label={label} />;
}

/** A numbered box on one side. `id` is the index of its change card. */
export interface PictureBox {
  readonly id: number; readonly number: number; readonly type: 'Added' | 'Removed' | 'Modified'; readonly side: Side; readonly box: Box;
  /** What a screen reader calls it (a PDF page's card: "Change 2, Image changed"); an area otherwise. */
  readonly name?: string;
}

/** SPEC section 2: the type as a symbol as well as a colour. */
export const SYMBOL = { Added: '+', Removed: '−', Modified: '~' } as const;

/** The pane size is measured, so fit to pane follows the window. jsdom has no layout: it gets a fixed size. */
function usePaneSize(ref: { current: HTMLElement | null }, key: string): Pane {
  const [pane, setPane] = useState<Pane>({ width: 400, height: 300 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => { const r = el.getBoundingClientRect(); if (r.width > 0 && r.height > 0) setPane({ width: r.width, height: r.height }); };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, key]); // another view puts the pane in another element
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

/** One picture at its real size: a blob URL of the file, or the upright pixels in a canvas. */
function Picture({ source, side }: { source: PictureSource; side: Side }) {
  const title = side === 'old' ? 'Old' : 'New';
  return source.raster
    ? <RasterCanvas raster={source.raster} size={source.size} label={`${title} version: ${source.name}`} />
    : <img src={source.url} alt={`${title} version: ${source.name}`} width={source.size.width} height={source.size.height} draggable={false} />;
}

/** A stage: its content at its own size, placed in the pane by one matrix, with the boxes that belong on it. */
function Stage({ size, side, view, move, boxes = [], current, ghost, onBox, children }: {
  size: Size; side: Side; view: View; move: PictureMove; boxes?: readonly PictureBox[]; current: number | undefined;
  /** The selected change's box from the other side, where its place is on this one: dashed, with the same number. */
  ghost?: PictureBox | undefined;
  /** When the boxes can be picked (an SVG's picture areas, decision 154). */
  onBox?: ((id: number) => void) | undefined;
  children?: ReactNode;
}) {
  // Borders and labels keep their screen size however far the picture is zoomed.
  const style = {
    width: size.width, height: size.height, transform: sideMatrix(view, side, move),
    '--inv': 1 / sideScale(view, side, move),
  } as CSSProperties;
  /**
   * The symbol of the change, drawn inside the box (Stage 11 Part F, SPEC decision 201): the type of a
   * change is never told by colour alone. The badge is at most 14 screen pixels and never bigger than
   * the box itself, so it covers no more of the picture than the box already marks.
   */
  const symbolOf = (b: PictureBox) => {
    const scale = sideScale(view, side, move);
    const smallest = Math.min(b.box.width * scale, b.box.height * scale);
    // At most 14 screen pixels, and never bigger than the box itself: it covers no more of the picture
    // than the box already marks.
    const size = Math.min(14, Math.max(smallest * 0.55, Math.min(smallest, 8)));
    return <span className={`pic-box__symbol pic-box__symbol--${b.type.toLowerCase()}`} aria-hidden="true"
      style={{ '--symbol': `${size}px` } as CSSProperties}>{SYMBOL[b.type]}</span>;
  };
  return (
    <div className="pv__stage" style={style}>
      {children}
      {[...boxes, ...(ghost ? [ghost] : [])].map((b, k) => {
        const style = { left: b.box.x, top: b.box.y, width: b.box.width, height: b.box.height };
        const className = `pic-box pic-box--${b.type.toLowerCase()}${current === b.id ? ' pic-box--current' : ''}${b === ghost ? ' pic-box--ghost' : ''}`;
        const label = b.name ?? `Area ${b.number}, ${b.type.toLowerCase()}`;
        // The ghost is the selected change's place on the other side: it is not a change of its own, so it has no symbol.
        const symbol = b === ghost ? null : symbolOf(b);
        // A box that can be picked is a button, so it can be reached with the keyboard too.
        return onBox
          ? <button key={b === ghost ? `ghost-${b.id}` : `${k}-${b.id}`} type="button" className={`${className} pic-box--pickable`}
            style={style} aria-label={label} aria-pressed={current === b.id} onClick={() => onBox(b.id)}>{symbol}</button>
          : <div key={b === ghost ? `ghost-${b.id}` : `${k}-${b.id}`} className={className} style={style}
            role="img" aria-label={label}>{symbol}</div>;
      })}
    </div>
  );
}

/** A layer of a single-picture view: as large as the pane, so a clip or an opacity is the pane's, not the picture's. */
function Layer({ id, style, children }: { id: string; style?: CSSProperties | undefined; children: ReactNode }) {
  return <div className="pv__layer" data-layer={id} style={style}>{children}</div>;
}

/**
 * The number labels of one pane, in screen pixels over the picture (not inside the stage, so a turned picture
 * keeps them upright). A label is drawn only where it fits without touching another or leaving the pane;
 * the selected change always has one (placeLabels).
 */
function Labels({ side, view, move, boxes, current, ghost, size }: {
  side: Side; view: View; move: PictureMove; boxes: readonly PictureBox[]; current: number | undefined; ghost: PictureBox | undefined; size: Pane;
}) {
  const all = [...boxes, ...(ghost ? [ghost] : [])];
  // The number only: the change's symbol is drawn inside the box itself (Stage 11 Part F, decision 201).
  const text = (b: PictureBox) => `${b.number}`;
  const key = (b: PictureBox, k: number) => (b === ghost ? `ghost-${b.id}` : `${k}-${b.id}`);
  const places = placeLabels(all.map((b, k) => ({ id: key(b, k), rect: paneRect(view, side, move, b.box), text: text(b), selected: current === b.id })), size);
  return (
    <div className="pv__labels" aria-hidden="true">
      {all.flatMap((b, k) => {
        const id = key(b, k), at = places.get(id);
        return at ? [<span key={id} className={`pic-label pic-label--${b.type.toLowerCase()}${current === b.id ? ' pic-label--current' : ''}${b === ghost ? ' pic-label--ghost' : ''}`}
          style={{ left: at.x, top: at.y, width: at.width, height: LABEL_HEIGHT }}>{text(b)}</span>] : [];
      })}
    </div>
  );
}

const ZOOM_STEP = 1.25;
const PAN_STEP = 48;

/** One view state for both panes: wheel, drag, pinch and keys on either pane change it, and both follow (VIEW-12). */
function useSharedView(fit: View, pane: Pane) {
  const [custom, setCustom] = useState<View | undefined>(undefined);
  const view = custom ?? fit;
  const latest = useRef({ fit, pane });
  latest.current = { fit, pane };
  // `change` starts from the fit while the user has not moved anything.
  const change = (next: (view: View, fit: View) => View) => setCustom((was) => {
    const base = was ?? latest.current.fit, moved = next(base, latest.current.fit);
    return moved === base ? was : moved;
  });
  const zoomBy = (factor: number, px?: number, py?: number) =>
    change((v, f) => zoomAbout(v, factor, f, px ?? latest.current.pane.width / 2, py ?? latest.current.pane.height / 2));
  const panBy = (dx: number, dy: number) => change((v) => ({ ...v, x: v.x + dx, y: v.y + dy }));
  return { view, custom, setCustom, change, zoomBy, panBy };
}

type Shared = ReturnType<typeof useSharedView>;

/**
 * A pane: the mouse, touch and keyboard controls of the shared view around what it is given to draw. `side` names
 * the pane for a screen reader: a single-picture view has one pane for both pictures.
 */
function ZoomPane({ name, shared, paneRef, single, children }: {
  name: string; shared: Shared; paneRef: { current: HTMLDivElement | null }; single: boolean; children: ReactNode;
}) {
  const { change, zoomBy, panBy, setCustom } = shared;
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const at = (e: PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  // The wheel must be able to stop the page scrolling, which React's own wheel handler cannot do.
  const zoomRef = useRef(zoomBy);
  zoomRef.current = zoomBy;
  useEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomRef.current(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [paneRef]);

  const onPointerDown = (e: PointerEvent) => {
    // A box that can be picked (an SVG's picture area, decision 154) is a button: picking it must not
    // start a drag, or the pane would take the pointer and the button would never be clicked.
    if ((e.target as HTMLElement).closest('.pic-box--pickable')) return;
    // Stage 11 Part E (SPEC decision 200): a drag in a pane must not select the text around it.
    // `user-select: none` on the pane is enough in Chromium and in Firefox, but in WebKit the
    // selection still started there and ran on into the text outside the pane, so a drag of the
    // picture left the change list highlighted. The default of the pointer down is what starts
    // that selection, so it is prevented here. The pane is focused by hand, because the default
    // that would focus it is prevented too.
    e.preventDefault();
    (e.currentTarget as HTMLElement).focus({ preventScroll: true });
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, at(e));
  };
  const onPointerMove = (e: PointerEvent) => {
    const before = pointers.current.get(e.pointerId);
    if (!before) return;
    const now = at(e);
    if (pointers.current.size === 1) {
      change((v) => ({ ...v, x: v.x + now.x - before.x, y: v.y + now.y - before.y }));
    } else if (pointers.current.size === 2) {
      // Pinch: zoom about the middle of the two fingers, and follow it as it moves.
      const other = [...pointers.current].find(([id]) => id !== e.pointerId)![1];
      const [d0, d1] = [Math.hypot(before.x - other.x, before.y - other.y), Math.hypot(now.x - other.x, now.y - other.y)];
      const [m0, m1] = [{ x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 }, { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }];
      change((v, f) => {
        const z = d0 > 0 ? zoomAbout(v, d1 / d0, f, m0.x, m0.y) : v;
        return { ...z, x: z.x + m1.x - m0.x, y: z.y + m1.y - m0.y };
      });
    }
    pointers.current.set(e.pointerId, now);
  };
  const onPointerEnd = (e: PointerEvent) => { pointers.current.delete(e.pointerId); };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const handled = e.key === '+' || e.key === '=' ? (zoomBy(ZOOM_STEP), true)
      : e.key === '-' || e.key === '_' ? (zoomBy(1 / ZOOM_STEP), true)
      : e.key === '0' ? (setCustom(undefined), true)
      : e.key === 'ArrowLeft' ? (panBy(PAN_STEP, 0), true)
      : e.key === 'ArrowRight' ? (panBy(-PAN_STEP, 0), true)
      : e.key === 'ArrowUp' ? (panBy(0, PAN_STEP), true)
      : e.key === 'ArrowDown' ? (panBy(0, -PAN_STEP), true) : false;
    if (handled) e.preventDefault();
  };

  return (
    <div className={`pv__pane${single ? ' pv__pane--single' : ''}`} ref={paneRef} tabIndex={0} role="group" onKeyDown={onKeyDown}
      aria-label={`${name}. Drag to move, scroll or pinch to zoom, plus and minus to zoom, arrow keys to move, 0 to fit.`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd}>
      {children}
    </div>
  );
}

/**
 * The slider's divider: drag it with a mouse or a finger, or move it with the left and right arrow keys when it has
 * the focus (Shift for a bigger step; Home and End for the ends). It is a child of the pane, so it stops the pane's
 * own drag and keys from also moving the picture.
 */
function Divider({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const set = (v: number) => onChange(Math.min(100, Math.max(0, v)));
  const dragging = useRef(false);
  const fromPointer = (e: PointerEvent) => {
    const r = e.currentTarget.parentElement!.getBoundingClientRect();
    if (r.width > 0) set(((e.clientX - r.left) / r.width) * 100);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const step = e.shiftKey ? DIVIDER_BIG_STEP : DIVIDER_STEP;
    const next = e.key === 'ArrowLeft' ? value - step : e.key === 'ArrowRight' ? value + step : e.key === 'Home' ? 0 : e.key === 'End' ? 100 : undefined;
    if (next === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    set(next);
  };
  return (
    <div className="pv__divider" role="slider" tabIndex={0} style={{ left: `${value}%` }} aria-orientation="horizontal"
      aria-label="Divider between the old picture on the left and the new picture on the right"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value)} aria-valuetext={`${Math.round(value)}% of the way across`}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => { e.stopPropagation(); dragging.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); fromPointer(e); }}
      onPointerMove={(e) => { if (dragging.current) { e.stopPropagation(); fromPointer(e); } }}
      onPointerUp={() => { dragging.current = false; }} onPointerCancel={() => { dragging.current = false; }}>
      <span className="pv__knob" aria-hidden="true"><ChevronsIcon /></span>
    </div>
  );
}

/** Overlay (VIEW-6): the new picture over the old one at a fixed blend. */
export const OVERLAY_BLEND = 0.5;

/** Slider (VIEW-7): where the divider starts, in percent of the pane's width. It never moves by itself. */
export const DIVIDER_START = 50;
const DIVIDER_STEP = 1;
const DIVIDER_BIG_STEP = 10;

/** Fade (VIEW-8): where the control starts, in percent of the new picture: 0 shows only the old picture, 100 only the new. */
export const FADE_START = 50;

/**
 * Flicker (VIEW-9) swaps the two pictures on a timer. Safety: never more than two changes a second (one full
 * old-new-old cycle a second at most), so it stays well under three flashes a second. The default is one change a second.
 */
export const FLICKER_INTERVAL_MS = 1000;
export const FLICKER_MIN_INTERVAL_MS = 500;

/**
 * The flicker's state. It runs only while its tab is open (leaving the tab clears the timer), and starts paused when the
 * system asks for reduced motion. A swap changes which layer is visible: nothing is decoded or drawn again.
 */
export function useFlicker(active: boolean) {
  const [playing, setPlaying] = useState(false);
  const [showNew, setShowNew] = useState(false);
  useEffect(() => {
    if (!active) return;
    setShowNew(false);
    setPlaying(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  }, [active]);
  useEffect(() => {
    if (!active || !playing) return;
    const timer = window.setInterval(() => setShowNew((was) => !was), Math.max(FLICKER_MIN_INTERVAL_MS, FLICKER_INTERVAL_MS));
    return () => window.clearInterval(timer);
  }, [active, playing]);
  return { playing, showNew, toggle: () => setPlaying((was) => !was) };
}

type LayerStyles ={ readonly old: CSSProperties | undefined; readonly new: CSSProperties | undefined };

function layerStyles(mode: PictureMode, divider: number, fade: number, showNew: boolean): LayerStyles {
  switch (mode) {
    // Old on the left of the divider, new on the right, as in Side by Side. The clip is the pane's, so zoom and pan do not move it.
    // At 100% the old picture is hidden, so "new only" holds even where the new picture is transparent.
    case 'fade': return { old: fade >= 100 ? { visibility: 'hidden' } : undefined, new: { opacity: fade / 100 } };
    case 'flicker': return { old: { visibility: showNew ? 'hidden' : 'visible' }, new: { visibility: showNew ? 'visible' : 'hidden' } };
    case 'slider': return { old: undefined, new: { clipPath: `inset(0 0 0 ${divider}%)` } };
    case 'overlay': return { old: undefined, new: { opacity: OVERLAY_BLEND } };
    default: return { old: undefined, new: undefined };
  }
}

/** The five views of a picture result (VIEW-5 to VIEW-9); documents keep Side by Side and Redline. */
export type PictureMode = 'side' | 'overlay' | 'slider' | 'fade' | 'flicker';

export function PictureViewer({ old, current: newer, move, boxes, details, selected, mode = 'side', missing, onBox }: {
  old: PictureSource; current: PictureSource; move: PictureMove; boxes: readonly PictureBox[];
  details: { readonly old: FileDetails; readonly new: FileDetails }; selected: number | undefined;
  mode?: PictureMode;
  /**
   * When the boxes can be picked: an SVG's picture areas are a view of their own and are never counted, so
   * they are picked on the picture (decision 154).
   */
  onBox?: ((id: number) => void) | undefined;
  /**
   * A side with no picture (Stage 6 Part F, SPEC decision 148: a PDF page only one file has). Its source is the other
   * side's, for the geometry only: Side by Side shows `pane` in its place, the one-pane views show only the other
   * picture with `note` above it.
   */
  missing?: { readonly side: Side; readonly pane: string; readonly note: string } | undefined;
}) {
  const single = mode !== 'side';
  const oldPane = useRef<HTMLDivElement>(null), newPane = useRef<HTMLDivElement>(null);
  const pane = usePaneSize(oldPane, single ? 'single' : 'side');
  const windowHeight = useWindowHeight();
  const scene = sceneBounds(old.size, newer.size, move);
  // The panes are as tall as the scene needs at their width, within a part of the window.
  const height = Math.round(Math.min(Math.max(pane.width * (scene.height / scene.width), 180), Math.max(240, windowHeight * 0.7)));
  const fit = fitView(scene, { width: pane.width, height });
  const [divider, setDivider] = useState(DIVIDER_START);
  const [fade, setFade] = useState(FADE_START);
  const flicker = useFlicker(mode === 'flicker' && !missing);
  // One view for every tab: switching tabs changes what is drawn, never where it is drawn.
  const shared = useSharedView(fit, { width: pane.width, height });
  const { view, custom, setCustom, zoomBy, change } = shared;

  // The selected change: its box on both sides, and in sight (NAV-1).
  // A change with a box on each side (a PDF image moved or resized, decision 148): the new one is selected, and the old
  // one is the dashed box, at its own place. Otherwise the dashed box is the selected one's place on the other side.
  const chosen = selected === undefined ? undefined : boxes.find((b) => b.id === selected && b.side === 'new') ?? boxes.find((b) => b.id === selected);
  const partner = chosen && boxes.find((b) => b.id === selected && b !== chosen);
  const ghost: PictureBox | undefined = partner ?? (chosen && { ...chosen, side: chosen.side === 'old' ? 'new' : 'old', box: counterpart(chosen.box, chosen.side, move) });
  const latest = useRef({ chosen, move, pane: { width: pane.width, height } });
  latest.current = { chosen, move, pane: { width: pane.width, height } };
  useEffect(() => {
    const { chosen: now, move: m, pane: size } = latest.current;
    if (!now) return;
    const inNew = now.side === 'new' ? now.box : movedBounds(m, now.box);
    change((v, f) => revealBox(v, inNew, size, f));
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  // What each layer of a single-picture view shows. Only opacity, visibility and clipping change: the pictures stay where they are.
  const styles = layerStyles(mode, divider, fade, flicker.showNew);
  // One picture only: it is shown as it is in every view, and the missing one is not drawn at all.
  const layers: LayerStyles = missing ? { old: missing.side === 'old' ? { display: 'none' } : undefined, new: missing.side === 'new' ? { display: 'none' } : undefined } : styles;
  // A single-picture view has one stage for both pictures, so every box is drawn on it in the new picture's pixels.
  const toNew = (b: PictureBox): PictureBox => (b.side === 'new' ? b : { ...b, side: 'new', box: movedBounds(move, b.box) });
  const onNew = boxes.filter((b) => b !== partner).map(toNew);
  const singleGhost = partner && toNew(partner);
  return (
    <div className="pv">
      <div className="pv__bar" role="toolbar" aria-label="Zoom both pictures">
        <button type="button" className="pill" onClick={() => zoomBy(1 / ZOOM_STEP)} aria-label="Zoom out"><MinusIcon /></button>
        <span className="pv__zoom" aria-live="polite">{Math.round(view.scale * 100)}%</span>
        <button type="button" className="pill" onClick={() => zoomBy(ZOOM_STEP)} aria-label="Zoom in"><PlusIcon /></button>
        <button type="button" className="pill" onClick={() => setCustom(undefined)} disabled={custom === undefined}><ResetIcon /> Reset to fit</button>
      </div>
      {missing && single && <p className="pv__controls pv__note" role="note">{missing.note}</p>}
      {mode === 'fade' && !missing && (
        <div className="pv__controls">
          <label htmlFor="pv-fade" className="pv__controls-title">Fade from old to new</label>
          <span className="pv__controls-end" aria-hidden="true">Old</span>
          <span className="pv__range">
            <input id="pv-fade" type="range" min={0} max={100} step={1} value={fade} onChange={(e) => setFade(Number(e.target.value))}
              aria-valuetext={fade === 0 ? 'Old picture only' : fade === 100 ? 'New picture only' : `${fade}% new picture, ${100 - fade}% old picture`} />
            <span className="pv__range__ring" aria-hidden="true" />
          </span>
          <span className="pv__controls-end" aria-hidden="true">New</span>
          <span className="pv__controls-value">{fade}% new</span>
        </div>
      )}
      {mode === 'flicker' && !missing && (
        <div className="pv__controls">
          <button type="button" className="pill" onClick={flicker.toggle} aria-pressed={!flicker.playing}>
            {flicker.playing ? <><PauseIcon /> Pause</> : <><PlayIcon /> Play</>}
          </button>
          <span className="pv__controls-value pv__controls-value--left">Showing the {flicker.showNew ? 'new' : 'old'} picture</span>
        </div>
      )}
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
      {single ? (
        <div className="pv__panes pv__panes--single" style={{ height }}>
          <ZoomPane name="Old and new picture" shared={shared} paneRef={oldPane} single>
            <Layer id="old" style={layers.old}><Stage size={old.size} side="old" view={view} move={move} current={selected}><Picture source={old} side="old" /></Stage></Layer>
            <Layer id="new" style={layers.new}><Stage size={newer.size} side="new" view={view} move={move} current={selected}><Picture source={newer} side="new" /></Stage></Layer>
            <Layer id="boxes"><Stage size={newer.size} side="new" view={view} move={move} boxes={onNew} current={selected} ghost={singleGhost} onBox={onBox} /></Layer>
            <Labels side="new" view={view} move={move} boxes={onNew} current={selected} ghost={singleGhost} size={{ width: pane.width, height }} />
            {mode === 'slider' && !missing && <Divider value={divider} onChange={setDivider} />}
          </ZoomPane>
        </div>
      ) : (
        <div className="sbs__row pv__panes" style={{ height }}>
          {([['old', old, oldPane], ['new', newer, newPane]] as const).map(([side, source, ref]) => {
            const mine = boxes.filter((b) => b.side === side && b !== partner), mirror = ghost?.side === side ? ghost : undefined;
            if (missing?.side === side) return <div key={side} ref={ref} className="pv__pane pv__pane--missing"><p>{missing.pane}</p></div>;
            return (
              <ZoomPane key={side} name={`${side === 'old' ? 'Old' : 'New'} picture`} shared={shared} paneRef={ref} single={false}>
                <Stage size={source.size} side={side} view={view} move={move} boxes={mine} current={selected} ghost={mirror} onBox={onBox}><Picture source={source} side={side} /></Stage>
                <Labels side={side} view={view} move={move} boxes={mine} current={selected} ghost={mirror} size={{ width: pane.width - 1, height }} />
              </ZoomPane>
            );
          })}
        </div>
      )}
    </div>
  );
}
