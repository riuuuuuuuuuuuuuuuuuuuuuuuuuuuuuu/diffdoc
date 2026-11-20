// The cap on a drawn PDF page (Stage 10 Part E2, plan decision 11): a page drawn for the views or
// for the picture comparison is at most 4,000 pixels on its longer side, the same rule the SVG
// drawing and the PNG export use.
//
// The cap is for the drawing, not for the reading: the reading of a scanned page draws at 300 dpi
// and is not capped. It is here:
// - `readers/pdf/ocr.ts`: OCR_DPI is 300.
// - `readers/pdf/pages.ts`: the page worker draws a scan with drawGrey at OCR_DPI.
// - `readers/pdf/read.ts`: the text reader draws a scan with drawGrey at OCR_DPI.
// The drawings for the views and for the picture comparison are the ones with the cap:
// - `compare.ts`: the picture comparison draws a page with drawCapped.
// - `worker/handler.ts`: the page views draw a page with drawCapped.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPdf } from './fixture.ts';
import { drawPageGrey, openPageReader } from './pages.ts';
import { nodeEnvironment } from './pdfjs-assets.node.ts';
import { PAGE_DRAW_MAX, cappedScale } from './draw.ts';
import { OCR_DPI } from './ocr.ts';
import { REDRAW_SCALE } from '../../compare/pageImages.ts';

/** A PDF with one page of the given size, in points. */
const onePage = (width: number, height: number) =>
  buildPdf({ pages: [{ texts: [{ text: 'A page.', x: 20, y: 20 }], width, height }] });

test('the cap: a page over 4,000 pixels on its longer side is drawn smaller for the views', async () => {
  // A page 2,000 points high: 4,167 pixels at 150 dpi, over the cap.
  const reader = await openPageReader(onePage(100, 2000), nodeEnvironment());
  try {
    const capped = await reader.drawCapped(1, REDRAW_SCALE);
    assert.equal(capped.raster.height, PAGE_DRAW_MAX, 'the page is drawn 4,000 pixels high');
    assert.equal(capped.raster.width, 200, 'the page keeps its shape');
    assert.ok(Math.max(capped.raster.width, capped.raster.height) <= PAGE_DRAW_MAX);
    // The drawing says the page was drawn smaller, so the page view can tell the user (Stage 10 Part F2).
    assert.equal(capped.smaller, true, 'the page says it was drawn smaller');
    // Without the cap, the same page is drawn at 150 dpi, as it always was.
    const full = await reader.draw(1, REDRAW_SCALE);
    assert.deepEqual([full.width, full.height], [209, 4167]);
  } finally {
    await reader.close();
  }
});

test('a page under the cap is drawn at 150 dpi, as it always was', async () => {
  const reader = await openPageReader(onePage(595, 842), nodeEnvironment());
  try {
    const capped = await reader.drawCapped(1, REDRAW_SCALE);
    assert.deepEqual([capped.raster.width, capped.raster.height], [1240, 1755]);
    // A page that fits is not drawn smaller, so the page view says nothing (Stage 10 Part F2).
    assert.equal(capped.smaller, false, 'the page does not say it was drawn smaller');
  } finally {
    await reader.close();
  }
});

test('the reading of a scanned page is not capped: it is drawn at 300 dpi, as it always was', async () => {
  // The same page: over the cap at 150 dpi, and over it at 300 dpi as well.
  const reader = await openPageReader(onePage(100, 2000), nodeEnvironment());
  try {
    const grey = await drawPageGrey(reader, 1, OCR_DPI);
    assert.deepEqual([grey.width, grey.height], [417, 8334], 'the page is drawn at 300 dpi, in full');
    assert.ok(grey.height > PAGE_DRAW_MAX, 'the page is over the cap, and is drawn at 300 dpi all the same');
  } finally {
    await reader.close();
  }
});

test('the cap is the scale of the page: a page over 4,000 pixels is drawn smaller, and no page is drawn bigger', () => {
  // A0: 841 x 1189 mm, 2,384 x 3,370 points.
  assert.equal(cappedScale(2384, 3370, REDRAW_SCALE), PAGE_DRAW_MAX / 3370);
  assert.ok(3370 * cappedScale(2384, 3370, REDRAW_SCALE) <= PAGE_DRAW_MAX);
  // A page that fits is drawn at the scale asked for.
  assert.equal(cappedScale(595, 842, REDRAW_SCALE), REDRAW_SCALE);
  assert.equal(cappedScale(0, 0, REDRAW_SCALE), REDRAW_SCALE);
});
