// PRV-6 for the picture views: the blob URLs of the user's files live only while a result is open.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import type { FileDetails, Raster } from '@diffdoc/engine';
import type { ChosenFiles } from './Home.tsx';
import type { Shown } from './Result.tsx';
import { usePictureSources } from './pictureSources.ts';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const details = (name: string): FileDetails => ({ name, sizeBytes: 10, format: 'png', dimensions: { width: 8, height: 6 } });
const shown = (extra: Partial<Shown> = {}): Shown => ({ kind: 'result', changes: [], notices: [], fileDetails: { old: details('a.png'), new: details('b.png') }, ...extra });
const chosen = (name: string) => ({ input: { name, bytes: new Uint8Array([1, 2, 3]) }, file: new File([new Uint8Array([1, 2, 3])], name), type: 'PNG' });
const files: ChosenFiles = { old: chosen('a.png'), new: chosen('b.png') };

function urls() {
  let n = 0;
  const made: string[] = [], revoked: string[] = [];
  URL.createObjectURL = () => { const u = `blob:${++n}`; made.push(u); return u; };
  URL.revokeObjectURL = (u: string) => { revoked.push(u); };
  return { made, revoked };
}

describe('usePictureSources', () => {
  it('makes one URL per file while a result is open and revokes both when it closes', () => {
    const { made, revoked } = urls();
    const { result, rerender } = renderHook(({ r }: { r: Shown | undefined }) => usePictureSources(r, files), { initialProps: { r: shown() as Shown | undefined } });
    expect(made).toHaveLength(2);
    expect(result.current?.old.url).toBe('blob:1');
    expect(revoked).toEqual([]);
    rerender({ r: undefined });
    expect(revoked).toEqual(made);
    expect(result.current).toBeUndefined();
  });

  it('revokes them when a new result replaces the old one, and when the page goes away', () => {
    const { made, revoked } = urls();
    const [first, second] = [shown(), shown()];
    const { rerender, unmount } = renderHook(({ r }: { r: Shown | undefined }) => usePictureSources(r, files), { initialProps: { r: first as Shown | undefined } });
    rerender({ r: second });
    expect(made).toHaveLength(4);
    expect(revoked).toEqual(['blob:1', 'blob:2']);
    unmount();
    expect(revoked).toEqual(made);
  });

  it('makes no URL for a file drawn from its upright pixels, and none for documents', () => {
    const { made } = urls();
    const raster: Raster = { width: 6, height: 8, data: new Uint8ClampedArray(6 * 8 * 4) };
    const withRaster = shown({ pictures: { upright: { old: raster } } });
    const { result } = renderHook(() => usePictureSources(withRaster, files));
    expect(made).toHaveLength(1);
    expect(result.current?.old.raster).toBe(raster);
    expect(result.current?.new.url).toBe('blob:1');
    const text = shown({ fileDetails: { old: { ...details('a.txt'), format: 'txt' }, new: { ...details('b.txt'), format: 'txt' } } });
    const docs = renderHook(() => usePictureSources(text, files));
    expect(docs.result.current).toBeUndefined();
    expect(made).toHaveLength(1);
  });
});
