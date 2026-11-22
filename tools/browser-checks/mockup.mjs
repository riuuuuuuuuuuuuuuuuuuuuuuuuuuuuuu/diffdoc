// The built site and the mockup, side by side (Stage 11 Part G2).
//
// The mockup (docs/mockup.jpg) is 1024 x 1536: the home screen on top (0 to 716),
// the result screen below (716 to 1536). This script takes the site at the
// mockup's own size (1024 wide), in the light colour scheme, in the state the
// mockup shows, and puts each screen beside the mockup's own crop.
//
// Usage: node tools/browser-checks/mockup.mjs [--out <dir>]
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs,
// or have "playwright" resolvable from here. See README.md.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import sharp from 'sharp';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = resolve(option('--dist', join(ROOT, 'apps/web/dist')));
const out = resolve(option('--out', join(ROOT, 'review-shots/s11-g2')));
const mockup = join(ROOT, 'docs/mockup.jpg');
const pair = join(ROOT, 'tools/browser-checks/pairs/mockup-word');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
if (!existsSync(mockup)) { console.error(`No mockup at ${mockup}.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');

/** The mockup's own measurements: the home screen on top, the result screen below it. */
const WIDTH = 1024;
const HOME_HEIGHT = 716;
const SPLIT = 716;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const p = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: WIDTH, height: HOME_HEIGHT }, colorScheme: 'light' });
const page = await context.newPage();
mkdirSync(out, { recursive: true });

// 1. The home screen, at the mockup's size, in the state the mockup shows: nothing chosen yet.
await page.goto(origin + '/');
await page.waitForSelector('.upload-card', { timeout: 30000 });
await page.waitForTimeout(300);
await page.screenshot({ path: join(out, 'site-home-1024.png') });
await page.screenshot({ path: join(out, 'site-home-full.png'), fullPage: true });
console.log('the home screen: taken');

// 2. The result screen, as the mockup shows it: a Word document, Side by Side.
await page.setInputFiles('input[type=file] >> nth=0', join(pair, 'Project_Proposal_v1.docx'));
await page.setInputFiles('input[type=file] >> nth=1', join(pair, 'Project_Proposal_v2.docx'));
await page.getByRole('button', { name: 'Compare Files' }).click();
await page.waitForSelector('main.results', { timeout: 180000 });
await page.waitForTimeout(1000);
const summary = (await page.locator('.summary').allTextContents()).join(' ').replace(/\s+/g, ' ').trim();
const title = (await page.locator('.results__title h1').allTextContents()).join(' ').trim();
const tabs = (await page.getByRole('tab').allTextContents()).map((t) => t.trim());
console.log(`the result screen: ${title} · ${summary} · tabs: ${tabs.join(', ')}`);
await page.screenshot({ path: join(out, 'site-result-1024.png') });
await page.screenshot({ path: join(out, 'site-result-full.png'), fullPage: true });
// The same screen at the site's own width, for the record.
const wide = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: 'light' });
const widePage = await wide.newPage();
await widePage.goto(origin + '/');
await widePage.setInputFiles('input[type=file] >> nth=0', join(pair, 'Project_Proposal_v1.docx'));
await widePage.setInputFiles('input[type=file] >> nth=1', join(pair, 'Project_Proposal_v2.docx'));
await widePage.getByRole('button', { name: 'Compare Files' }).click();
await widePage.waitForSelector('main.results', { timeout: 180000 });
await widePage.waitForTimeout(1000);
await widePage.screenshot({ path: join(out, 'site-result-1400.png') });
await wide.close();

await context.close();
await browser.close();
server.close();

// 3. The two images: the mockup's crop and the site's screen, side by side.
const compose = async (mockupCrop, siteShot, name) => {
  const a = await sharp(mockupCrop).png().toBuffer();
  const b = await sharp(siteShot).png().toBuffer();
  const am = await sharp(a).metadata();
  const bm = await sharp(b).metadata();
  const gap = 24;
  const width = am.width + gap + bm.width;
  const height = Math.max(am.height, bm.height);
  await sharp({ create: { width, height, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .composite([{ input: a, left: 0, top: 0 }, { input: b, left: am.width + gap, top: 0 }])
    .png()
    .toFile(join(out, name));
  console.log(`${name}: ${width} x ${height}`);
};

await sharp(mockup).extract({ left: 0, top: 0, width: WIDTH, height: HOME_HEIGHT }).toFile(join(out, 'mockup-home.png'));
await sharp(mockup).extract({ left: 0, top: SPLIT, width: WIDTH, height: 1536 - SPLIT }).toFile(join(out, 'mockup-result.png'));
await compose(join(out, 'mockup-home.png'), join(out, 'site-home-1024.png'), 'side-by-side-home.png');
await compose(join(out, 'mockup-result.png'), join(out, 'site-result-1024.png'), 'side-by-side-result.png');
console.log(`done: ${out}`);
