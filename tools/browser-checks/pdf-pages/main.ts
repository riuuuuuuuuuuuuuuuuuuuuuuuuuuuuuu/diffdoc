// The page side of pdf-pages.mjs: the engine's real comparison worker (with its page workers) and a check
// worker, built by Vite with the web app's config and served by `vite preview` with the policy header.

import { ComparisonWorker } from '@diffdoc/engine';
import type { PageFingerprint } from '../../../packages/engine/src/readers/pdf/pages.ts';
import EngineWorker from '@diffdoc/engine/worker?worker';
import CheckWorker from './check.worker.ts?worker';
import { hash64 } from '../../../packages/engine/src/readers/pdf/hash.ts';

const client = new ComparisonWorker(() => new EngineWorker());
const assetBase = new URL('/pdfjs/', location.href).href;
const bytes = async (url: string) => new Uint8Array(await (await fetch(url)).arrayBuffer());

/** A short, comparable form of each fingerprint: the thumbnail as a hash, never its values (decision 139). */
const summary = (pages: readonly PageFingerprint[]) => pages.map((p) => ({
  n: p.number, size: [p.width, p.height], textHash: p.textHash, textLength: p.text.length, bands: p.bands.length,
  thumb: hash64(p.thumbnail), images: p.images.map((i) => `${i.x},${i.y},${i.width},${i.height} ${i.pixelWidth}x${i.pixelHeight} ${i.hash}`), slow: p.slowPath,
}));

const w = window as unknown as Record<string, unknown>;
w.violations = [] as string[];
document.addEventListener('securitypolicyviolation', (e) => (w.violations as string[]).push(`${e.violatedDirective} ${e.blockedURI}`));

w.readPair = async (oldUrl: string, newUrl: string, workers?: number) => {
  const [o, n] = await Promise.all([bytes(oldUrl), bytes(newUrl)]);
  let progress = 0;
  let last: unknown = null;
  const t = performance.now();
  const run = await client.readPages({ name: 'old.pdf', bytes: o }, { name: 'new.pdf', bytes: n }, assetBase, (p) => { progress++; last = p; }, workers);
  const ms = Math.round(performance.now() - t);
  if (run.kind !== 'pages') return { kind: run.kind, detail: run.kind === 'failed' ? run.error : run.kind === 'refused' ? run.message : '', ms };
  return { kind: 'pages', ms, workers: run.workers, progress, last, old: summary(run.old), new: summary(run.new) };
};

let long: Promise<string> | undefined;
w.longProgress = 0;
w.startLong = async (oldUrl: string, newUrl: string) => {
  const [o, n] = await Promise.all([bytes(oldUrl), bytes(newUrl)]);
  w.longProgress = 0;
  long = client.readPages({ name: 'old.pdf', bytes: o }, { name: 'new.pdf', bytes: n }, assetBase, (p) => { w.longProgress = p.page; }).then((r) => r.kind);
};
w.cancel = async () => {
  client.cancel();
  const outcome = await long;
  long = undefined;
  return outcome;
};

w.checkFixtures = (names: string[]) => new Promise((resolve) => {
  const worker = new CheckWorker();
  // pdf.js's in-thread worker also posts a "ready" message from the worker scope; only the answer counts.
  worker.onmessage = (e) => { if (!('fixtures' in e.data)) return; resolve(e.data); worker.terminate(); };
  worker.onerror = (e) => { resolve({ error: e.message }); worker.terminate(); };
  worker.postMessage({ names, base: new URL('/files/fixtures/', location.href).href, assetBase });
});

w.ready = true;
