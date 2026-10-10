// What the user is told, SPEC.md section 8, word for word.

const MB = 1_000_000; // SPEC section 7

export const MESSAGES = {
  /** Section 8 shows the 50 MB case; the same wording names the limit that applies (section 7). */
  fileTooLarge: (bytes: number, limitBytes: number) =>
    `This file is ${Math.round(bytes / MB)} MB. DiffDoc compares files up to ${Math.round(limitBytes / MB)} MB.` as const,
  tooManyPages: (pages: number) => `This PDF has ${pages} pages. DiffDoc compares up to 300 pages.` as const,
  cannotPair:
    "These two files can't be compared with each other. Choose two documents of the same type, two images, or two SVG files.",
  unsupportedFormat: (extension: string) =>
    `DiffDoc doesn't support .${extension} files. It compares PDF, DOCX, TXT, MD, PNG, JPG, WEBP and SVG.` as const,
  passwordProtected: "This PDF is password-protected, so DiffDoc can't open it. Remove the password and try again.",
  damaged: "This file is damaged and couldn't be opened.",
  unsafe: "This file couldn't be opened safely, so DiffDoc stopped.",
  identical: 'These two files are identical.',
  noDifferences: 'No differences found.',
  reducedSize:
    'This image is larger than 50 megapixels, so it was compared at reduced size. Very small changes may not show.',
  scanned: 'This file is a scan. DiffDoc read the text from the pages, so a few changes may be reading errors.',
  heavyOnPhone: 'This is a big comparison for a phone and may take a few minutes.',
  cancelled: 'Comparison cancelled. Nothing was uploaded.',
} as const;

type Text<T> = T extends (...args: never[]) => infer R ? R : T;
type MessageText<K extends keyof typeof MESSAGES> = Text<(typeof MESSAGES)[K]>;

/** Why a comparison stopped before producing a result. */
export type RefusalMessage = MessageText<
  'fileTooLarge' | 'tooManyPages' | 'cannotPair' | 'unsupportedFormat' | 'passwordProtected' | 'damaged' | 'unsafe'
>;

/** Shown alongside a result. */
export type NoticeMessage = MessageText<'identical' | 'noDifferences' | 'reducedSize' | 'scanned'>;
