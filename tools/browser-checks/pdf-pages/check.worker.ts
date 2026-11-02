// Runs the page-reading service itself in a Chromium worker under the policy header: the fast path against the
// slow path on every fixture, in the same renderer (SPEC Stage 6 decision 142), and the fixed hash vector that
// hash.test.ts checks in Node (decision 143).

import { browserEnvironment, readPdfPages, type PageFingerprint } from '../../../packages/engine/src/readers/pdf/pages.ts';
import { hash64 } from '../../../packages/engine/src/readers/pdf/hash.ts';

const same = (a: PageFingerprint, b: PageFingerprint) =>
  JSON.stringify({ ...a, thumbnail: [...a.thumbnail], slowPath: 0 }) === JSON.stringify({ ...b, thumbnail: [...b.thumbnail], slowPath: 0 });

self.onmessage = async (event: MessageEvent<{ names: string[]; base: string; assetBase: string }>) => {
  const { names, base, assetBase } = event.data;
  const env = browserEnvironment(assetBase);
  const vector = hash64(Uint8Array.from({ length: 1027 }, (_, k) => (k * 31 + 7) & 255));
  const fixtures: Record<string, unknown> = {};
  const hashes: Record<string, string[]> = {};
  try {
    for (const name of names) {
      const bytes = new Uint8Array(await (await fetch(`${base}${name}.pdf`)).arrayBuffer());
      const auto = await readPdfPages(bytes, env);
      const slow = await readPdfPages(bytes, env, { path: 'slow' });
      hashes[name] = auto.flatMap((p) => p.images.map((i) => i.hash));
      fixtures[name] = {
        pages: auto.length,
        slowPath: auto.map((p) => p.slowPath),
        images: auto.map((p) => p.images.length),
        equal: auto.length === slow.length && auto.every((p, k) => same(p, slow[k]!)),
        imagesEqual: auto.every((p, k) => JSON.stringify(p.images) === JSON.stringify(slow[k]?.images)),
        thumbnailsEqual: auto.every((p, k) => p.thumbnail.join() === slow[k]?.thumbnail.join()),
        // Same-run only (decision 139): which pages draw alike, and whether anything dark was drawn at all.
        thumbHash: hash64(Uint8Array.from(auto.flatMap((p) => [...p.thumbnail]))),
        darkest: Math.min(...auto.flatMap((p) => [...p.thumbnail])),
      };
    }
    self.postMessage({ vector, fixtures, hashes, VideoFrame: typeof VideoFrame, ImageDecoder: typeof ImageDecoder });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? `${error.name}: ${error.message}` : String(error), fixtures });
  }
};
