// The worker that draws the PNG export (Stage 9 Part D, plan decision 6): the picture is drawn on
// an OffscreenCanvas in a worker, off the page's main thread, so a big export never freezes the
// page (PERF-1). The page sends the layout (the steps of the drawing) and the pictures' pixels
// (ImageBitmaps, which are moved without a copy); the worker sends the picture back.
import { drawPng, type PngContext } from './pngDraw.ts';
import type { PngLayout } from './pngLayout.ts';

/** What the page sends. */
export interface PngRequest {
  readonly layout: PngLayout;
  readonly pictures: readonly { readonly id: string; readonly bitmap: ImageBitmap }[];
}

/** What the worker sends back. */
export type PngReply = { readonly blob: Blob } | { readonly error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<PngRequest>) => void) | null;
  postMessage: (message: PngReply, transfer?: Transferable[]) => void;
};

scope.onmessage = (event) => {
  const { layout, pictures } = event.data;
  void (async () => {
    try {
      const canvas = new OffscreenCanvas(layout.width, layout.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('the picture could not be drawn');
      const map = new Map<string, CanvasImageSource>(pictures.map((p) => [p.id, p.bitmap]));
      drawPng(ctx as unknown as PngContext, layout, map);
      const blob = await canvas.convertToBlob({ type: 'image/png' });
      // The pixels are let go as soon as they are in the picture (PRV-6).
      for (const picture of pictures) picture.bitmap.close();
      scope.postMessage({ blob });
    } catch (error) {
      scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
    }
  })();
};
