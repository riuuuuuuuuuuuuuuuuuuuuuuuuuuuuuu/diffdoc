// DEVELOPMENT ONLY (Stage 5, Part B2): the two picture files side by side,
// plain and fitted to the pane, from blob URLs of the user's own files. Shown
// only on the dev server with ?pictures in the address. In the production
// build `import.meta.env.DEV` is false, `useDevPictures` is the empty
// function below, and everything else in this file is removed from the bundle.
import { useEffect, useState, type ReactNode } from 'react';
import type { RasterFormat } from '@diffdoc/engine';
import type { ChosenFiles } from './Home.tsx';
import type { Shown } from './Result.tsx';

const MIME: Record<RasterFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const isPicture = (format: string): format is RasterFormat => format in MIME;

function DevPictures({ urls, names }: { urls: readonly [string, string]; names: readonly [string, string] }) {
  const side = (url: string, name: string, title: string) => (
    <figure style={{ margin: 0, minWidth: 0 }}>
      <figcaption style={{ marginBottom: 6, fontSize: '0.85rem', color: 'var(--muted)', overflowWrap: 'anywhere' }}>{title}: {name}</figcaption>
      <img src={url} alt={`${title} version: ${name}`} style={{ display: 'block', maxWidth: '100%', height: 'auto', border: '1px solid var(--border)' }} />
    </figure>
  );
  return (
    <div aria-label="Development only: the two files as pictures" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12 }}>
      {side(urls[0], names[0], 'Old')}
      {side(urls[1], names[1], 'New')}
    </div>
  );
}

function usePictures(result: Shown | undefined, files: ChosenFiles): ReactNode {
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
  return urls && result ? <DevPictures urls={urls} names={[result.fileDetails.old.name, result.fileDetails.new.name]} /> : undefined;
}

export const useDevPictures: (result: Shown | undefined, files: ChosenFiles) => ReactNode =
  import.meta.env.DEV ? usePictures : () => undefined;
