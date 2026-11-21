// Decoder parity, self-test and speed in a real browser (Chromium, through
// Playwright), for SPEC Stage 5 decision 89. Not part of `npm run check`.
//
// 1. Builds decoders-worker.ts (the engine's browser decoder, self-test, JPEG
//    and WebP readers and reduction) into a worker bundle with Vite.
// 2. Makes test pictures with sharp, reads them in Node through the readers
//    with sharp standing in for the browser, and in Chromium through the
//    readers with the browser's decoder (ImageDecoder, then again with the
//    canvas path), and compares: lossless must be equal, lossy within 2
//    levels per channel.
// 3. Checks the self-test passes in Chromium, and fails with injected noise.
// 4. Times decoding of 12 MP and 50 MP JPEG and WebP files, and the
//    reduction of a 63 MP picture, in the browser worker.
// 5. The same parity check on every file of every picture pair in the answer
//    key (img-* and the unsafe pairs that hold pictures), Stage 5 Part B2.
//
// Usage: node tools/browser-checks/decoders.mjs [--no-timing] [--full]
//   --full  every orientation tag 1 to 8 and every file of every picture pair; the default checks one
//           representative file per format and per feature (orientation, alpha, CMYK, animated, 16-bit)
// Exits with code 1 if a parity or self-test check fails.
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { readJpg } from '../../packages/engine/src/readers/jpg/read.ts';
import { readWebp } from '../../packages/engine/src/readers/webp/read.ts';
import { readPng } from '../../packages/engine/src/readers/png/read.ts';
import { useDecoder } from '../../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../../packages/engine/src/readers/raster/sharp-decoder.node.ts';
import { MESSAGES } from '../../packages/engine/src/model/messages.ts';

const timing = !process.argv.includes('--no-timing');
const full = process.argv.includes('--full');
const here = fileURLToPath(new URL('.', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'diffdoc-decoders-'));
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');

// 1. The worker bundle, minified as in production.
const { build } = await import('vite');
await build({
  configFile: false, logLevel: 'warn',
  build: { outDir: dir, emptyOutDir: false, minify: true, target: 'es2022', lib: { entry: join(here, 'decoders-worker.ts'), formats: ['es'], fileName: () => 'worker.js' } },
});
writeFileSync(join(dir, 'index.html'), '<!doctype html><title>decoders</title>');

// 2. Test pictures: 256 × 192, smooth with some texture, like a photo.
const W = 256, H = 192;
const rgb = Buffer.alloc(W * H * 3), rgba = Buffer.alloc(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const p = y * W + x, t = ((x * 7) ^ (y * 13)) & 31;
  const c = [(x + t) & 255, (y + 2 * t) & 255, (x + y + 3 * t) >> 1 & 255];
  rgb.set(c, p * 3);
  rgba.set([...c, x < 64 ? 255 : (x * 3 + y) & 255], p * 4);
}
const opaque = () => sharp(rgb, { raw: { width: W, height: H, channels: 3 } });
const alpha = () => sharp(rgba, { raw: { width: W, height: H, channels: 4 } });
const frame = (red) => sharp({ create: { width: 32, height: 24, channels: 4, background: { r: red, g: 90, b: 30, alpha: 1 } } }).png().toBuffer();
const files = {
  'webp-lossless.webp': [await opaque().webp({ lossless: true }).toBuffer(), 'exact'],
  'webp-lossless-alpha.webp': [await alpha().webp({ lossless: true, exact: true }).toBuffer(), 'report'],
  'webp-lossy.webp': [await opaque().webp({ quality: 90 }).toBuffer(), 2],
  'webp-lossy-alpha.webp': [await alpha().webp({ quality: 90 }).toBuffer(), 'report'],
  'webp-animated.webp': [await sharp([await frame(10), await frame(200)], { join: { animated: true } }).webp({ lossless: true }).toBuffer(), 'exact'],
  'webp-orientation-6.webp': [await opaque().webp({ lossless: true }).withMetadata({ orientation: 6 }).toBuffer(), 'exact'],
  'jpg-baseline.jpg': [await opaque().jpeg({ quality: 90 }).toBuffer(), 2],
  'jpg-progressive.jpg': [await opaque().jpeg({ quality: 90, progressive: true }).toBuffer(), 2],
  'jpg-444.jpg': [await opaque().jpeg({ quality: 100, chromaSubsampling: '4:4:4' }).toBuffer(), 2],
  'jpg-orientation-6.jpg': [await opaque().jpeg({ quality: 90 }).withMetadata({ orientation: 6 }).toBuffer(), 2],
  'jpg-p3.jpg': [await opaque().jpeg({ quality: 90 }).withIccProfile('p3').toBuffer(), 2],
  'jpg-cmyk.jpg': [await opaque().toColourspace('cmyk').jpeg({ quality: 90 }).toBuffer(), 'report'],
};
// A 16-bit RGB PNG (the same plain-JavaScript reader runs in both, so this checks it loads in the worker).
const sixteen = Buffer.alloc(W * H * 3 * 2);
for (let i = 0; i < W * H * 3; i++) sixteen.writeUInt16LE((i * 257) & 0xffff, i * 2);
files['png-16bit.png'] = [await sharp(sixteen, { raw: { width: W, height: H, channels: 3, depth: 'ushort' } }).png().toBuffer(), 'exact'];
for (let o = 1; o <= 8 && full; o++) {
  files[`jpg-orientation-${o}.jpg`] = [await opaque().jpeg({ quality: 90 }).withMetadata({ orientation: o }).toBuffer(), 2];
  files[`webp-orientation-${o}.webp`] = [await opaque().webp({ lossless: true }).withMetadata({ orientation: o }).toBuffer(), 'exact'];
}
const whole = files['jpg-baseline.jpg'][0];
files['jpg-truncated.jpg'] = [whole.subarray(0, Math.floor(whole.length * 0.6)), MESSAGES.damaged];
// 5. Every picture file of the answer key: PNG and lossless WebP must be equal, JPEG within 2 levels,
// and a refused file must be refused the same way in both. PNG is plain JavaScript, so it is the
// same code in both; it is here so that every file of every picture pair is read in Chromium.
const keyPairs = join(here, '../../answer-key/pairs');
// By default one representative per format and feature: a PNG, a JPEG, a lossless WebP, a JPEG stored
// sideways, and the two refused files.
const representatives = { 'img-01-one-area-edited': ['old'], 'img-12-camera-data-edited': ['old'], 'img-09-png-vs-webp': ['new'], 'img-10-orientation': ['new'], 'unsafe-08-pixel-bomb': ['new'], 'unsafe-09-damaged-image': ['new'] };
for (const id of readdirSync(keyPairs).filter((d) => d.startsWith('img-') || ['unsafe-08-pixel-bomb', 'unsafe-09-damaged-image'].includes(d)).sort()) {
  if (!full && !(id in representatives)) continue;
  const expected = JSON.parse(readFileSync(join(keyPairs, id, 'expected.json'), 'utf8'));
  for (const side of full ? ['old', 'new'] : representatives[id]) {
    const file = readdirSync(join(keyPairs, id)).find((f) => f.startsWith(`${side}.`));
    const refused = expected.outcome === 'refuse' && expected.file === side;
    // A refused file is refused with the exact message the answer key expects (Stage 11 Part B,
    // decision 198 (c): a picture over the ceiling is refused with its own size).
    const expect = refused ? expected.message : file.endsWith('.jpg') ? 2 : 'exact';
    files[`${id}-${file}`] = [readFileSync(join(keyPairs, id, file)), expect];
  }
}
const lossy = files['webp-lossy.webp'][0];
files['webp-truncated.webp'] = [lossy.subarray(0, Math.floor(lossy.length * 0.6)), MESSAGES.damaged];
for (const [name, [bytes]] of Object.entries(files)) writeFileSync(join(dir, name), bytes);

useDecoder(sharpDecoder);
const nodeRead = async (name, bytes) => {
  try {
    const read = await (name.endsWith('.jpg') ? readJpg(new Uint8Array(bytes)) : name.endsWith('.png') ? readPng(new Uint8Array(bytes)) : readWebp(new Uint8Array(bytes)));
    return { size: read.size, animated: read.animated, data: read.pixels.data };
  } catch (error) {
    return { refusal: error.refusal ?? String(error) };
  }
};
const nodeReads = new Map(); // each file is read in Node once, not once per path

/**
 * Largest difference per channel and how many values differ, leaving out the
 * hidden colour of pixels fully transparent on both sides (decision 97 makes
 * those equal whatever colour they hide); and the same for pixels whose alpha
 * is between 1 and 254 on either side.
 */
function compare(a, b) {
  let max = 0, differ = 0, maxPartial = 0, differPartial = 0, partial = 0, maxBlended = 0;
  const over = (x, p, c, background) => (x[p + c] * x[p + 3] + background * (255 - x[p + 3])) / 255;
  for (let p = 0; p < a.length; p += 4) {
    for (let c = 0; c < 3; c++) for (const bg of [0, 255]) maxBlended = Math.max(maxBlended, Math.abs(over(a, p, c, bg) - over(b, p, c, bg)));
    const hidden = a[p + 3] === 0 && b[p + 3] === 0;
    const isPartial = !hidden && (a[p + 3] !== 255 || b[p + 3] !== 255);
    if (isPartial) partial++;
    for (let c = hidden ? 3 : 0; c < 4; c++) {
      const d = Math.abs(a[p + c] - b[p + c]);
      if (!d) continue;
      differ++; max = Math.max(max, d);
      if (isPartial) { differPartial++; maxPartial = Math.max(maxPartial, d); }
    }
  }
  return { max, differ, maxPartial, differPartial, partial, maxBlended };
}

// 3. In Chromium.
const types = { '.html': 'text/html', '.js': 'text/javascript' };
const server = createServer((req, res) => {
  const p = join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/$/, '/index.html'));
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`; // localhost is a secure context, so ImageDecoder is there
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${origin}/`);
await page.evaluate(() => {
  const worker = new Worker('/worker.js', { type: 'module' });
  let queue = Promise.resolve();
  window.ask = (request) => (queue = queue.then(() => new Promise((done) => { worker.onmessage = (e) => done(e.data); worker.postMessage(request); })));
});
const ask = (request) => page.evaluate((r) => window.ask(r), request);

let failed = false;
const fail = (line) => { failed = true; console.log(`FAIL ${line}`); };
console.log(`Chromium ${browser.version()}`);

for (const canvas of [false, true]) {
  const st = await ask({ op: 'selfTest', canvas });
  const path = canvas ? 'canvas' : st.imageDecoder ? 'ImageDecoder' : 'canvas (no ImageDecoder)';
  console.log(`\nPath: ${path}`);
  console.log(`  self-test: ${st.faithful ? 'passes' : 'FAILS'}; with injected noise: ${st.noisy ? 'PASSES' : 'fails, as it should'}`);
  if (!st.faithful || st.noisy) fail(`self-test on ${path}`);
  for (const [name, [bytes, expect]] of Object.entries(files)) {
    const [inBrowser, inNode] = [await ask({ op: 'read', url: `/${name}`, format: name.endsWith('.jpg') ? 'jpg' : name.endsWith('.png') ? 'png' : 'webp', canvas }), (nodeReads.get(name) ?? nodeReads.set(name, await nodeRead(name, bytes)).get(name))];
    if (inBrowser.error) { fail(`${name}: ${inBrowser.error}`); continue; }
    if (inBrowser.data) inBrowser.data = Buffer.from(inBrowser.data, 'base64');
    if (typeof expect === 'string' && expect !== 'exact' && expect !== 'report') {
      const ok = inBrowser.refusal === expect && inNode.refusal === expect;
      console.log(`  ${name}: browser "${inBrowser.refusal}", Node "${inNode.refusal}"`);
      if (!ok) fail(`${name} should be refused with "${expect}"`);
      continue;
    }
    if (inBrowser.refusal || inNode.refusal) { fail(`${name}: browser ${inBrowser.refusal}, Node ${inNode.refusal}`); continue; }
    if (inBrowser.size.width !== inNode.size.width || inBrowser.size.height !== inNode.size.height || inBrowser.animated !== inNode.animated) {
      fail(`${name}: browser ${JSON.stringify(inBrowser.size)} animated ${inBrowser.animated}, Node ${JSON.stringify(inNode.size)} animated ${inNode.animated}`);
      continue;
    }
    const d = compare(inBrowser.data, inNode.data);
    const partial = d.partial ? `; pixels with partial alpha: ${d.partial}, values differing ${d.differPartial}, max ${d.maxPartial}; blended over white and over black, max ${d.maxBlended.toFixed(2)}` : '';
    const verdict = expect === 'report' ? 'report' : (expect === 'exact' ? d.max === 0 : d.max <= expect) ? 'ok' : 'FAIL';
    console.log(`  ${name}: ${inBrowser.size.width} × ${inBrowser.size.height}${inBrowser.animated ? ' animated' : ''}, max difference ${d.max} (${d.differ} values differ)${partial} [${expect === 'exact' ? 'must be equal' : expect === 'report' ? 'reported only' : `within ${expect}`}: ${verdict}]`);
    if (verdict === 'FAIL') fail(name);
  }
}

// 4. Speed.
if (timing) {
  console.log('\nTimes in the browser worker (best of 2):');
  const big = async (width, height) => {
    const base = sharp({ create: { width: 400, height: 300, channels: 3, noise: { type: 'gaussian', mean: 128, sigma: 40 } } }).png();
    return sharp(await base.toBuffer()).resize(width, height, { kernel: 'cubic' }).raw().toBuffer({ resolveWithObject: true });
  };
  for (const [label, width, height] of [['12 MP', 4000, 3000], ['50 MP', 8660, 5773]]) {
    const { data, info } = await big(width, height);
    const raw = () => sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } });
    writeFileSync(join(dir, 'big.jpg'), await raw().jpeg({ quality: 90 }).toBuffer());
    writeFileSync(join(dir, 'big.webp'), await raw().webp({ quality: 90 }).toBuffer());
    for (const [file, type] of [['big.jpg', 'image/jpeg'], ['big.webp', 'image/webp']]) {
      for (const canvas of [false, true]) {
        let best = Infinity;
        for (let run = 0; run < 2; run++) {
          const r = await ask({ op: 'decode', url: `/${file}`, type, keep: false, canvas });
          if (r.error) { fail(`${label} ${file}: ${r.error}`); break; }
          best = Math.min(best, r.ms);
        }
        console.log(`  ${label} ${type === 'image/jpeg' ? 'JPEG' : 'WebP lossy'}, ${canvas ? 'canvas path' : 'ImageDecoder'}: ${(best / 1000).toFixed(2)} s`);
      }
    }
  }
  let best = Infinity;
  for (let run = 0; run < 2; run++) best = Math.min(best, (await ask({ op: 'reduce', width: 9720, height: 6480 })).ms);
  console.log(`  Reduction, 63 MP (9720 × 6480) to 50 MP: ${(best / 1000).toFixed(2)} s`);
}

await browser.close();
server.close();
rmSync(dir, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
