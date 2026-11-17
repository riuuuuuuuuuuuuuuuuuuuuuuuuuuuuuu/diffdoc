// A file of ours could not be loaded (Stage 10 Part B, SPEC decision 186): the network, not the
// user's file, is the problem. The screen says so in MESSAGES.partNotLoaded, and never says that
// the file could not be opened safely: that would be false, because the file is fine.
//
// The failure is found where the tool is loaded: the comparison worker, the page worker, pdf.js
// and its worker module, the standard fonts and the wasm fallbacks pdf.js fetches itself, the
// reading engine with its core and its English model, jsPDF and the report's font. It is never
// found by looking at the user's file: a damaged file still gets the damaged-file message.

/** The error a file of ours that could not be loaded becomes. */
export class LoadFailure extends Error {
  constructor(message = 'A file of DiffDoc could not be loaded.') {
    super(message);
    this.name = 'LoadFailure';
  }
}

/** Whether an error is a load failure: the class, or the flag that comes back from a worker. */
export function isLoadFailure(error: unknown): boolean {
  if (error instanceof LoadFailure) return true;
  return typeof error === 'object' && error !== null && (error as { load?: unknown }).load === true;
}

/** Whether a file of ours could not be loaded since the last {@link resetLoadFailure}. */
let failed = false;

/** Records that a file of ours could not be loaded. */
export function noteLoadFailure(): void { failed = true; }

/** Whether a file of ours could not be loaded. */
export function loadFailure(): boolean { return failed; }

/** Forgets the recorded failures: the start of a new operation. */
export function resetLoadFailure(): void { failed = false; }
