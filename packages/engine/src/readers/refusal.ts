// A reader that cannot open a file stops with one of the section 8 messages.
// It throws a ReadRefusal; compareFiles turns it into a refusal of that file.
// Anything else a reader throws is an engine failure (Stage 3 decision 18).

import { MESSAGES, type RefusalMessage } from '../model/messages.ts';

export class ReadRefusal extends Error {
  readonly refusal: RefusalMessage;
  constructor(refusal: RefusalMessage) {
    super(refusal);
    this.refusal = refusal;
  }
}

export const damaged = () => new ReadRefusal(MESSAGES.damaged);
export const unsafe = () => new ReadRefusal(MESSAGES.unsafe);
/**
 * Stage 11 Part B (SPEC decision 198): a picture over the ceiling of LIMITS.imageCeilingMegapixels.
 * The message names the picture's own size, so it does not blame the user's photo.
 */
export const pictureTooLarge = (pixels: number) => new ReadRefusal(MESSAGES.pictureTooLarge(pixels));
