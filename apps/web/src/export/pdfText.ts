// Text in a script the PDF's font does not hold (Chinese, Japanese, Arabic, Hindi, ...) is drawn
// by the browser into a small picture, and the picture is put in the PDF (Stage 9 Part E1, plan
// decision 7). The text stays readable, but it is a picture there: it cannot be selected or
// searched in the PDF. The HTML export keeps it as real text.
//
// The browser draws it with the fonts the device has, so a device with no font for the script
// shows the fallback it has for it.

/** How much bigger than the text the picture is drawn, so it stays sharp in the PDF. */
export const TEXT_PICTURE_SCALE = 4;

/** What a run of text needs to be drawn as a picture. */
export interface TextSize {
  /** The width of the text, in points. */
  readonly width: number;
  /** The height of the text, in points. */
  readonly height: number;
  /** How far the baseline is from the top of the text, in points. */
  readonly ascent: number;
}

/** A run of text drawn as a picture. */
export interface TextPicture extends TextSize {
  /** The picture as PNG data, a `data:image/png;base64,...` URL. */
  readonly dataUrl: string;
}

/** Whether a text is written from right to left (Arabic, Hebrew). */
export function isRightToLeft(text: string): boolean {
  return /[\u0590-\u05ff\u0600-\u06ff\u0700-\u074f\u0750-\u077f\u08a0-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u.test(text);
}

/** The size of a run of text, in points, as the browser would draw it. */
export function measureText(text: string, size: number): TextSize | undefined {
  if (typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  context.font = `${size * TEXT_PICTURE_SCALE}px sans-serif`;
  context.textBaseline = 'alphabetic';
  const metrics = context.measureText(text);
  const ascent = metrics.actualBoundingBoxAscent || size * TEXT_PICTURE_SCALE * 0.8;
  const descent = metrics.actualBoundingBoxDescent || size * TEXT_PICTURE_SCALE * 0.2;
  const scale = TEXT_PICTURE_SCALE;
  return { width: metrics.width / scale, height: (ascent + descent) / scale, ascent: ascent / scale };
}

/**
 * A run of text as a picture: the browser draws it, and the PDF puts the picture where the text
 * would have been.
 */
export function textPicture(text: string, size: number, colour = '#111827'): TextPicture | undefined {
  if (!text || typeof document === 'undefined') return undefined;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  const scale = TEXT_PICTURE_SCALE;
  const font = `${size * scale}px sans-serif`;
  context.font = font;
  context.textBaseline = 'alphabetic';
  context.textAlign = 'left';
  const metrics = context.measureText(text);
  const ascent = metrics.actualBoundingBoxAscent || size * scale * 0.8;
  const descent = metrics.actualBoundingBoxDescent || size * scale * 0.2;
  const width = Math.ceil(metrics.width) + 2;
  const height = Math.ceil(ascent + descent) + 2;
  canvas.width = width;
  canvas.height = height;
  // The canvas is a new one after the resize, so the settings are made again.
  const drawn = canvas.getContext('2d');
  if (!drawn) return undefined;
  drawn.font = font;
  drawn.textBaseline = 'alphabetic';
  // The text is drawn from the left, whatever the direction: an Arabic text is written from the
  // right, but it must not run off the left of the picture.
  drawn.textAlign = 'left';
  drawn.direction = isRightToLeft(text) ? 'rtl' : 'ltr';
  drawn.fillStyle = colour;
  drawn.fillText(text, 1, 1 + ascent);
  const dataUrl = canvas.toDataURL('image/png');
  canvas.width = 0;
  canvas.height = 0;
  if (!dataUrl.startsWith('data:image/png;base64,')) return undefined;
  return { dataUrl, width: width / scale, height: height / scale, ascent: ascent / scale };
}
