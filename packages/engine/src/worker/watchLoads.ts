// Watches the files our workers load (Stage 10 Part B, SPEC decision 186).
//
// The workers fetch files of their own: pdf.js fetches the standard fonts itself, and the reading
// engine fetches its core and its model. A fetch of ours that fails is the network's problem,
// not the user's file's, so it is recorded as a load failure: the comparison then says so
// (MESSAGES.partNotLoaded) instead of saying that the file could not be opened safely.
//
// The watch is installed in the worker entry points only: the answer key runs in Node, where there
// is no network to watch.

import { noteLoadFailure } from '../model/load.ts';

/** The scope of a worker: the global object, with its own fetch. */
export interface LoadScope {
  fetch: typeof fetch;
}

/**
 * Installs the watch in a worker scope.
 *
 * Two signs are watched: a fetch that is refused (the network, or the file is not there), and
 * pdf.js's own warning when it loads its no-WebAssembly fallbacks: pdf.js loads them with a
 * dynamic import of its own and only warns when that fails, so the warning is the only sign that
 * a file of ours did not arrive.
 */
export function watchLoads(scope: LoadScope): void {
  const original = scope.fetch.bind(scope);
  scope.fetch = async (input, init) => {
    try {
      return await original(input, init);
    } catch (error) {
      // An aborted request is a cancellation, not a file that could not be loaded.
      if ((error as { name?: string } | null)?.name !== 'AbortError') noteLoadFailure();
      throw error;
    }
  };
  const warn = console.warn.bind(console);
  console.warn = (...args: unknown[]) => {
    const text = args.map((arg) => String(arg)).join(' ');
    if (/failed to fetch|error fetching|could not fetch/i.test(text)) noteLoadFailure();
    warn(...args);
  };
}
