// The SVG drawing in a real browser (Chromium, through Playwright), and against
// Node's drawing (Stage 6 Part K1, SPEC decision 153). Not part of `npm run check`.
//
// 1. Builds the drawing (the page's own module, apps/web/src/svgDrawing.ts) into a
//    bundle with Vite.
// 2. Serves it from 127.0.0.1 and opens it in Chromium.
// 3. Draws every SVG pair of the answer key in the browser and in Node (sharp), and
//    compares the areas: the same number, the same labels, the same places on the
//    3 x 3 grid, and boxes that overlap. The browser and librsvg do not draw text
//    alike, so the boxes may move a little (decision 153).
// 4. Checks that no request leaves the page: the drawing is of the cleaned text, so
//    nothing is fetched (decision 137).
//
// Usage: node tools/browser-checks/svg-drawing.mjs
// Exits with code 1 if a check fails.
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { readSvg } from '../../packages/engine/src/readers/svg/read.ts';
import { drawSvgNode } from '../../packages/engine/src/readers/svg/draw.node.ts';
import { compareSvgDrawings, svgCanvasSize, svgDrawingSize, svgDrawingText, svgMapping } from '../../packages/engine/src/compare/svgPictures.ts';
import { formatLocation } from '../../packages/engine/src/model/location.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const pairs = join(here, '..', '..', 'answer-key', 'pairs');
const dir = mkdtempSync(join(tmpdir(), 'diffdoc-svg-drawing-'));
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');

// 1. The bundle.
const { build } = await import('vite');
await build({
  configFile: false, logLevel: 'warn',
  build: { outDir: dir, emptyOutDir: false, minify: true, target: 'es2022', lib: { entry: join(here, 'svg-drawing.ts'), formats: ['es'], fileName: () => 'drawing.js' } },
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><title>svg drawing</title><script type="module" src="/drawing.js"></script>');

// 2. The pairs: the drawing request the engine gives the page, and Node's own drawing.
const ids = ['svg-01-colour-changed', 'svg-02-shape-added', 'svg-03-source-reordered', 'svg-04-text-edited',
  'svg-05-shape-moved', 'svg-06-reformatted', 'svg-07-style-vs-attribute',
  'unsafe-10-svg-external-reference', 'unsafe-12-svg-huge-canvas'];
const read = (id, name) => readSvg(new Uint8Array(readFileSync(join(pairs, id, name))), name);
const requests = [];
for (const id of ids) {
  const oldSvg = read(id, 'old.svg');
  const newSvg = read(id, 'new.svg');
  const size = svgDrawingSize(svgCanvasSize(oldSvg.root)); // both sides at the old file's canvas (decision 153)
  requests.push({
    id,
    draw: {
      old: svgDrawingText(oldSvg.cleaned, size),
      new: svgDrawingText(newSvg.cleaned, size),
      size,
      oldMapping: svgMapping(oldSvg.root, size),
      newMapping: svgMapping(newSvg.root, size),
    },
  });
}

// 3. In Chromium.
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer((req, res) => {
  const p = join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const page = await browser.newPage();
const outside = [];
page.on('request', (request) => { if (!request.url().startsWith(origin) && !request.url().startsWith('blob:')) outside.push(request.url()); });
const errors = [];
page.on('pageerror', (error) => errors.push(String(error)));
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
await page.goto(`${origin}/`);

let failed = false;
const fail = (line) => { failed = true; console.log(`  FAIL ${line}`); };
console.log(`Chromium ${browser.version()}`);

/** Do two boxes share at least one pixel? */
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const { id, draw } of requests) {
  const [oldPicture, newPicture] = await Promise.all([drawSvgNode(draw.old, draw.size), drawSvgNode(draw.new, draw.size)]);
  const inNode = compareSvgDrawings(oldPicture, newPicture, { old: draw.oldMapping, new: draw.newMapping });
  const inBrowser = await page.evaluate((d) => window.svgCheck.drawPair(d), draw);
  const nodeAreas = inNode.areas.map((a) => ({ label: a.label, location: formatLocation(a.location), box: a.detail.box }));
  console.log(`\n${id}: drawn at ${draw.size.width} x ${draw.size.height}`);
  console.log(`  Node:    ${nodeAreas.length} area(s) ${nodeAreas.map((a) => `${a.label} @ ${a.location} ${JSON.stringify(a.box)}`).join(', ') || '-'} (${inNode.note})`);
  console.log(`  Browser: ${inBrowser.areas.length} area(s) ${inBrowser.areas.map((a) => `${a.label} @ ${a.location} ${JSON.stringify(a.box)}`).join(', ') || '-'} (${inBrowser.note})`);
  if (nodeAreas.length !== inBrowser.areas.length) fail(`${id}: ${nodeAreas.length} areas in Node, ${inBrowser.areas.length} in the browser`);
  else {
    for (const [k, area] of nodeAreas.entries()) {
      const other = inBrowser.areas[k];
      if (area.label !== other.label || area.location !== other.location) fail(`${id}: area ${k + 1} is ${area.label} @ ${area.location} in Node and ${other.label} @ ${other.location} in the browser`);
      else if (!overlaps(area.box, other.box)) fail(`${id}: area ${k + 1} boxes do not overlap: Node ${JSON.stringify(area.box)}, browser ${JSON.stringify(other.box)}`);
    }
  }
  if (inNode.note !== inBrowser.note) fail(`${id}: the line is "${inNode.note}" in Node and "${inBrowser.note}" in the browser`);
}

if (outside.length) fail(`requests left the page: ${outside.join(', ')}`);
if (errors.length) fail(`console or page errors: ${errors.join(' | ')}`);
console.log(`\nRequests outside our own origin: ${outside.length}; console or page errors: ${errors.length}`);

await browser.close();
server.close();
rmSync(dir, { recursive: true, force: true });
if (failed) { console.log('\nSVG DRAWING CHECK FAILED'); process.exit(1); }
console.log('\nSVG drawing check passed');
