// The one background worker every comparison runs in (IN-9, PERF-1). The page
// talks to it only through the engine's ComparisonWorker client.
import { ComparisonWorker } from '@diffdoc/engine';
import EngineWorker from '@diffdoc/engine/worker?worker';

export const comparer = new ComparisonWorker(() => new EngineWorker());

/** File sizes as the mockup writes them ("452 KB"). KB and MB are 1,000 and 1,000,000 bytes (SPEC section 7). */
export function formatSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} bytes`;
  if (bytes < 999_500) return `${Math.round(bytes / 1000)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}
