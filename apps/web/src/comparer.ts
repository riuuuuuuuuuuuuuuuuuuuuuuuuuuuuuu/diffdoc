// The one background worker every comparison runs in (IN-9, PERF-1). The page
// talks to it only through the engine's ComparisonWorker client.
import { ComparisonWorker } from '@diffdoc/engine';
export { formatSize } from '@diffdoc/engine';
import EngineWorker from '@diffdoc/engine/worker?worker';

export const comparer = new ComparisonWorker(() => new EngineWorker());
