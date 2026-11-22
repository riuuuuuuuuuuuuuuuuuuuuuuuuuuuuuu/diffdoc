// The stray tiles on the built site (Stage 11 Part G2): the picture result of a pair that is the
// same photo at a fractional ratio, with the tiles the comparison reports.
//
// Usage: node tools/browser-checks/stray-tiles-site.mjs [--dist <dir>] [--out <file>] [--old <png>] [--new <png>]
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs,
// or have "playwright" resolvable from here. See README.md.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = resolve(option('--dist', join(ROOT, 'apps/web/dist')));
const out = resolve(option('--out', join(ROOT, 'review-shots/s11-g2/stray-tiles-site.png')));
const oldPng = resolve(option('--old', join(ROOT, 'review-shots/s11-g2/stray-tiles-480/original.png')));
const newPng = resolve(option('--new', join(ROOT, 'review-shots/s11-g2/stray-tiles-480/ratio-1.5-720x540.png')));
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const p = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, colorScheme: 'light' });
const page = await context.newPage();
await page.goto(origin + '/');
await page.setInputFiles('input[type=file] >> nth=0', oldPng);
await page.setInputFiles('input[type=file] >> nth=1', newPng);
await page.getByRole('button', { name: 'Compare Files' }).click();
await page.waitForSelector('main.results', { timeout: 180000 });
await page.waitForTimeout(1200);
const summary = (await page.locator('.summary').allTextContents()).join(' ').replace(/\s+/g, ' ').trim();
const cards = (await page.locator('.changes__list button').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim());
console.log(`the result: ${summary}`);
console.log(`the change list: ${cards.join(' ; ') || '(nothing)'}`);
mkdirSync(dirname(out), { recursive: true });
await page.screenshot({ path: out, fullPage: true });
console.log(`the screenshot: ${out}`);
await context.close();
await browser.close();
server.close();
