// DEVELOPMENT ONLY (Stage 5, Parts B2 and C): the two picture files side by
// side, fitted to the pane, from blob URLs of the user's own files, with a
// numbered box on each area (IMG-3): Area removed on the old picture, Area
// added and Area changed on the new one. The change being looked at has its
// box drawn thicker. Shown only on the dev server with ?pictures in the
// address. In the production build `import.meta.env.DEV` is false,
// `useDevPictures` is the empty function below, and everything else in this
// file is removed from the bundle.
import { useEffect, useState, type ReactNode } from 'react';
import type { RasterFormat, Size } from '@diffdoc/engine';
import type { ChosenFiles } from './Home.tsx';
import { isArea, type Shown } from './Result.tsx';

const MIME: Record<RasterFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const isPicture = (format: string): format is RasterFormat => format in MIME;

/** SPEC section 2: the type as a symbol as well as a colour. */
const SYMBOL = { Added: '+', Removed: '−', Modified: '~' } as const;

interface Box { readonly index: number; readonly number: number; readonly type: keyof typeof SYMBOL; readonly x: number; readonly y: number; readonly width: number; readonly height: number }

/** The boxes each side draws, from the area cards. */
function boxes(shown: Shown): { old: Box[]; new: Box[] } {
  const out: { old: Box[]; new: Box[] } = { old: [], new: [] };
  shown.changes.forEach((card, index) => {
    if (!isArea(card)) return;
    const side = card.label === 'Area removed' ? out.old : out.new;
    side.push({ index, number: card.location.area, type: card.type, ...card.detail.box });
  });
  return out;
}

function Side({ url, name, title, size, marks, current }: {
  url: string; name: string; title: 'Old' | 'New'; size: Size | undefined; marks: Box[]; current: number | undefined;
}) {
  const pct = (v: number, of: number) => `${(100 * v) / of}%`;
  return (
    <figure style={{ margin: 0, minWidth: 0 }}>
      <figcaption style={{ marginBottom: 6, fontSize: '0.85rem', color: 'var(--muted)', overflowWrap: 'anywhere' }}>{title}: {name}</figcaption>
      <div className="pic">
        <img src={url} alt={`${title} version: ${name}`} />
        {size && marks.map((b) => (
          <div key={b.index} className={`pic-box pic-box--${b.type.toLowerCase()}${current === b.index ? ' pic-box--current' : ''}`}
            style={{ left: pct(b.x, size.width), top: pct(b.y, size.height), width: pct(b.width, size.width), height: pct(b.height, size.height) }}
            aria-label={`Area ${b.number}, ${b.type.toLowerCase()}`}>
            <span className="pic-box__number" aria-hidden="true">{b.number} {SYMBOL[b.type]}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

export function DevPictures({ urls, shown, current }: { urls: readonly [string, string]; shown: Shown; current: number | undefined }) {
  const marks = boxes(shown);
  const { old: o, new: n } = shown.fileDetails;
  return (
    <div aria-label="Development only: the two files as pictures" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12 }}>
      <Side url={urls[0]} name={o.name} title="Old" size={o.dimensions} marks={marks.old} current={current} />
      <Side url={urls[1]} name={n.name} title="New" size={n.dimensions} marks={marks.new} current={current} />
    </div>
  );
}

type DevView = ((current: number | undefined) => ReactNode) | undefined;

function usePictures(result: Shown | undefined, files: ChosenFiles): DevView {
  const [urls, setUrls] = useState<readonly [string, string] | undefined>(undefined);
  const on = new URLSearchParams(window.location.search).has('pictures');
  useEffect(() => {
    const oldFile = files.old, newFile = files.new;
    const { old: o, new: n } = result?.fileDetails ?? {};
    if (!on || !o || !n || !oldFile || !newFile || !isPicture(o.format) || !isPicture(n.format)) { setUrls(undefined); return; }
    const make = (bytes: Uint8Array, format: RasterFormat) => URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: MIME[format] }));
    const made = [make(oldFile.input.bytes, o.format), make(newFile.input.bytes, n.format)] as const;
    setUrls(made);
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, [result, files, on]);
  return urls && result ? (current) => <DevPictures urls={urls} shown={result} current={current} /> : undefined;
}

export const useDevPictures: (result: Shown | undefined, files: ChosenFiles) => DevView =
  import.meta.env.DEV ? usePictures : () => undefined;
