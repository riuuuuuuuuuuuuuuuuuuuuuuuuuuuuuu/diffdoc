// The two picture files for the picture views (Part F1), kept only while a result is open.
import { useEffect, useState } from 'react';
import { RASTER_FORMATS, type FileDetails, type Raster, type RasterFormat, type Size } from '@diffdoc/engine';
import type { ChosenFiles } from './Home.tsx';
import type { PictureSource } from './PictureView.tsx';
import type { PictureSources, Shown } from './Result.tsx';

const MIME: Record<RasterFormat, string> = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const isPicture = (format: string): format is RasterFormat => (RASTER_FORMATS as readonly string[]).includes(format);

/**
 * The two picture files as blob URLs for the picture views (Part F1). The URLs live only while this result is
 * open: closing it, starting another comparison or cancelling revokes them (PRV-6).
 */
export function usePictureSources(result: Shown | undefined, files: ChosenFiles): PictureSources | undefined {
  const [sources, setSources] = useState<PictureSources | undefined>(undefined);
  useEffect(() => {
    const oldFile = files.old, newFile = files.new;
    const { old: o, new: n } = result?.fileDetails ?? {};
    if (!o || !n || !oldFile || !newFile || !isPicture(o.format) || !isPicture(n.format) || !o.dimensions || !n.dimensions) { setSources(undefined); return; }
    // A file with an orientation tag is drawn from the upright pixels the worker made, not from the file (no URL then).
    const upright = result?.pictures?.upright;
    const urls: string[] = [];
    const source = (bytes: Uint8Array, d: FileDetails, size: Size, raster: Raster | undefined): PictureSource => {
      if (raster) return { name: d.name, size, raster };
      const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: MIME[d.format as RasterFormat] }));
      urls.push(url);
      return { name: d.name, size, url };
    };
    setSources({ old: source(oldFile.input.bytes, o, o.dimensions, upright?.old), new: source(newFile.input.bytes, n, n.dimensions, upright?.new) });
    return () => { urls.forEach((url) => URL.revokeObjectURL(url)); setSources(undefined); };
  }, [result, files]);
  return sources;
}
