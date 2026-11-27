// Stage 12 Part E2: the code context of the views.
//
// It holds the grammar of each side of the comparison (the old file and the new file) and the
// highlighter, once that has loaded. Without the highlighter the code is drawn Plain.
import { createContext } from 'react';
import type { TokensOf } from './codeTokens.tsx';

/**
 * The highlighter's module: the chunk that is fetched when a code result is shown. The type only
 * is used here, so nothing of the chunk is in the main bundle.
 */
export type Highlighter = typeof import('./codeHighlight.ts');

export interface CodeLanguages {
  /** The grammar of the old file (the left pane of the Side by Side view). */
  readonly old?: string | undefined;
  /** The grammar of the new file (the right pane, Redline and Text View). */
  readonly new?: string | undefined;
  /** The highlighter, once its chunk has loaded. */
  readonly tokens?: TokensOf | undefined;
}

export const CodeContext = createContext<CodeLanguages>({});
