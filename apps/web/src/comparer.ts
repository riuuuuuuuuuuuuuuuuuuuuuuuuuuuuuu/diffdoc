// The one background worker every comparison runs in (IN-9, PERF-1). The page
// talks to it only through the engine's ComparisonWorker client.
import { ComparisonWorker } from '@diffdoc/engine';
export { formatSize } from '@diffdoc/engine';
import EngineWorker from '@diffdoc/engine/worker?worker';

let createWorker = () => new EngineWorker();
// DEVELOPMENT ONLY (Stage 5, Part B2): with ?pictures on the dev server, a worker that also reads PNG, JPG
// and WEBP, which are still off the site (SPEC decision 90). `import.meta.env.DEV` is false in the
// production build, so this block and the worker it loads are removed from it.
if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('pictures')) {
  const { default: PictureWorker } = await import('@diffdoc/engine/worker/dev-pictures?worker');
  createWorker = () => new PictureWorker();
}

export const comparer = new ComparisonWorker(createWorker);
