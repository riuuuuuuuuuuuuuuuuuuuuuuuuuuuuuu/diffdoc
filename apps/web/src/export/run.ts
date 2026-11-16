// How a slow export says how far it is, and how it is stopped (Stage 9 Part F, plan decision 10).
//
// The screen gives every export the same two things: how to say how far it is (the line under the
// button), and whether the user asked for it to stop (the Cancel). An export that is stopped gives
// back nothing, so nothing is saved.
export interface ExportRun {
  /** Says how far the export is: `done` of `total`. The unit is the export's own. */
  readonly progress?: ((done: number, total: number) => void) | undefined;
  /** Whether the export was asked to stop. */
  readonly cancelled: () => boolean;
}

/** A run that says nothing and is never stopped (a test, a quick export). */
export const noRun: ExportRun = { cancelled: () => false };
