// When the line under the button and the Cancel appear while the PDF report is made (Stage 9 Part F,
// plan decision 10): the report lets the page breathe between the pictures, so the line and the
// Cancel appear after about a second and the page is never held. This measure says when they
// appeared, and that the Cancel saves nothing.
//
// Usage:
//   node tools/browser-checks/make-export-pairs.ts
//   npm run build && node tools/browser-checks/export-cancel-appears.mjs
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
import { createServer as createNetServer } from 'node:net';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';
const { chromium } = await import(process.env.PLAYWRIGHT);
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const dir = '/home/kawai/comparison web/tools/browser-checks/pairs/export-300-pages-size';
const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: resolve('apps/web/dist') }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
const page = await context.newPage();
await page.goto(origin + '/');
await page.locator('input[type=file]').nth(0).setInputFiles(join(dir, 'old.pdf'));
await page.locator('input[type=file]').nth(1).setInputFiles(join(dir, 'new.pdf'));
await page.getByRole('button', { name: 'Compare Files' }).click();
await page.waitForSelector('main.results', { timeout: 600000 });
await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: 600000 });
await page.waitForFunction(() => !document.querySelector('.export__button')?.disabled, undefined, { timeout: 600000 });
await page.locator('.export__button').click();
await page.waitForSelector('#export-menu:not([hidden])');
const started = Date.now();
const wait = page.waitForEvent('download', { timeout: 600000 });
await page.locator('[data-export="pdf"]').click();
await page.waitForSelector('.export__cancel', { timeout: 60000 });
const at = (Date.now() - started) / 1000;
const line = await page.locator('#export-off').textContent().catch(() => 'none');
console.log(`the line and the Cancel appeared after ${at.toFixed(1)} s: "${line}"`);
// The Cancel works: nothing is saved.
await page.locator('.export__cancel').click();
const saved = await Promise.race([wait.then(() => 'the file was saved'), new Promise((r) => setTimeout(() => r('nothing was saved'), 8000))]);
console.log(`after the Cancel: ${saved}`);
await browser.close();
await server.close();
