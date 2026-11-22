// Drags the pictures with the mouse in the built site and checks that each drag moves them by the whole distance
// (Stage 5 Part G1, SPEC decision 127). The fault it guards against: a drag in a picture pane started a text
// selection; a later drag that began inside it became the browser's own drag of the selected picture (dragstart,
// then pointercancel), so the picture stopped after its first step while a faded copy followed the pointer.
//
// Usage: node tools/browser-checks/picture-drag.mjs [--dist <dir>] [--browser chromium|firefox|webkit] [<dir::pair> ...]
//   default pairs: answer-key/pairs::img-26-upscaled-soft (different sizes) and answer-key/pairs::img-02-several-areas-edited
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs, or have "playwright" resolvable
// from here. See README.md. Exits with code 1 when a check fails.
import { createServer } from 'node:http';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const BROWSER = option('--browser', 'chromium');
const jobs = args.length ? args : ['answer-key/pairs::img-26-upscaled-soft', 'answer-key/pairs::img-02-several-areas-edited'];
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, firefox, webkit } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const browserType = BROWSER === 'firefox' ? firefox : BROWSER === 'webkit' ? webkit : chromium;
console.log(`the browser: ${BROWSER}`);

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer((req, res) => {
  const p = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await browserType.launch();

// Small and large drags in four directions, then the same again: the second round is where the fault showed.
const DRAGS = [[20, 0], [300, 0], [-20, 0], [-300, 0], [0, 20], [0, 150], [0, -20], [0, -150]];
const matrix = (t) => (/matrix\(([^)]+)\)/.exec(t)?.[1].split(',').map(Number) ?? null);
let failed = false;

for (const job of jobs) {
  const [dir, pair] = job.split('::');
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await page.goto(origin + '/');
  const files = readdirSync(join(dir, pair));
  const pick = (side) => join(dir, pair, files.find((f) => f.startsWith(side + '.') || f.includes(`_${side}.`)));
  await page.locator('input[type=file]').nth(0).setInputFiles(pick('old'));
  await page.locator('input[type=file]').nth(1).setInputFiles(pick('new'));
  await page.getByRole('button', { name: 'Compare Files' }).click();
  await page.locator('.pv__pane').first().waitFor({ timeout: 120000 });

  for (const view of ['Overlay', 'Side by Side']) {
    await page.getByRole('tab', { name: view, exact: true }).click();
    if (await page.getByRole('button', { name: 'Reset to fit' }).isEnabled()) await page.getByRole('button', { name: 'Reset to fit' }).click();
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      window.__events = [];
      for (const pane of document.querySelectorAll('.pv__pane'))
        for (const t of ['selectstart', 'dragstart', 'pointercancel']) pane.addEventListener(t, () => window.__events.push(t), true);
    });
    const newStage = view === 'Overlay' ? '.pv__layer[data-layer=new] .pv__stage' : '.pv__pane:last-child .pv__stage';
    const oldStage = view === 'Overlay' ? '.pv__layer[data-layer=old] .pv__stage' : '.pv__pane:first-child .pv__stage';
    const read = () => page.evaluate(([n, o]) => [getComputedStyle(document.querySelector(n)).transform, getComputedStyle(document.querySelector(o)).transform], [newStage, oldStage]);
    const box = await page.locator(view === 'Overlay' ? '.pv__pane' : '.pv__pane:last-child').first().boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    const problems = [];
    for (const round of [1, 2]) for (const [dx, dy] of DRAGS) {
      const [before, beforeOld] = (await read()).map(matrix);
      await page.mouse.move(cx, cy);
      await page.mouse.down();
      const steps = Math.max(2, Math.round(Math.hypot(dx, dy) / 10));
      for (let k = 1; k <= steps; k++) await page.mouse.move(cx + (dx * k) / steps, cy + (dy * k) / steps);
      await page.mouse.up();
      await page.waitForTimeout(50);
      const [after, afterOld] = (await read()).map(matrix);
      // The new picture moves by the mouse's distance, and the old one by the same amount, so they stay lined up.
      const moved = [after[4] - before[4], after[5] - before[5]], movedOld = [afterOld[4] - beforeOld[4], afterOld[5] - beforeOld[5]];
      if (Math.abs(moved[0] - dx) > 0.5 || Math.abs(moved[1] - dy) > 0.5 || Math.abs(movedOld[0] - dx) > 0.5 || Math.abs(movedOld[1] - dy) > 0.5)
        problems.push(`round ${round} drag ${dx},${dy} moved new ${moved.map((v) => v.toFixed(1))} old ${movedOld.map((v) => v.toFixed(1))}`);
    }
    const events = await page.evaluate(() => window.__events);
    const selected = await page.evaluate(() => [...document.querySelectorAll('.pv__pane img, .pv__pane canvas')].some((el) => getSelection().containsNode(el, true)));
    if (events.length) problems.push(`events in the pane: ${[...new Set(events)].map((e) => `${e} x${events.filter((x) => x === e).length}`).join(', ')}`);
    if (selected) problems.push('a picture is inside the page selection');
    console.log(`${pair} ${view}: ${problems.length ? 'FAIL\n  ' + problems.join('\n  ') : `ok (${DRAGS.length * 2} drags, each moved by its whole distance; no selection, no browser drag)`}`);
    if (problems.length) failed = true;
  }
  await page.close();
}
await browser.close(); server.close();
process.exitCode = failed ? 1 : 0;
