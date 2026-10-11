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
