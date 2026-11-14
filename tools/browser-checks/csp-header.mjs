// The Content-Security-Policy as an HTTP header (Stage 6 Part B2). Serves the built site with `vite preview`, which
// sends the policy as a header on every response, as the host does from public/_headers. Checks in Chromium:
// - the page and the comparison worker script arrive with the header, equal to the meta tag;
// - a text pair, a picture pair and a PDF pair still compare, with no console error and no policy violation;
// - inside the comparison worker, eval, new Function and a fetch to another origin are blocked
//   (the other origin is a local server on another port that logs every request it gets; it must get none),
//   and WebAssembly compiles: the policy allows it on purpose, because the reading engine of the scanned
//   pages is WebAssembly (SPEC decision 159, plan decision 8).
// The probes run after a timer, outside Playwright's own evaluation: DevTools evaluations are allowed to eval
// by default (CDP Runtime.evaluate allowUnsafeEvalBlockedByCSP), so a probe run inside one reads eval as "1".
//
// Usage: npm run build && node tools/browser-checks/csp-header.mjs [--dist <dir>]
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs, or have "playwright" resolvable
// from here. See README.md. Exits with code 1 when a check fails.
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const PAIRS = [['text', 'answer-key/pairs/text-01-words-edited'], ['picture', 'answer-key/pairs/img-02-several-areas-edited'], ['pdf', 'answer-key/pairs/pdf-01-text-edited']];

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;
const hits = [];
const sink = createServer((req, res) => { hits.push(req.url); res.writeHead(200, { 'access-control-allow-origin': '*' }); res.end('sink'); }).listen(0, '127.0.0.1');
await new Promise((r) => sink.once('listening', r));
const SINK = `http://127.0.0.1:${sink.address().port}/from-worker`;

const PROBE = `(async (sink) => {
  await new Promise((r) => setTimeout(r, 0));
  const err = (e) => e.name + ': ' + e.message.slice(0, 80);
  const out = {};
  try { out.eval = String((0, eval)('1')); } catch (e) { out.eval = err(e); }
  try { out.newFunction = String(new Function('return 1')()); } catch (e) { out.newFunction = err(e); }
  try { await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])); out.wasm = 'compiled'; } catch (e) { out.wasm = err(e); }
  try { out.fetch = 'status ' + (await fetch(sink)).status; } catch (e) { out.fetch = err(e); }
  return out;
})(${JSON.stringify(SINK)})`;

let failed = false;
const check = (ok, line) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };
const browser = await chromium.launch();
try {
  for (const [kind, dir] of PAIRS) {
    const context = await browser.newContext(); const page = await context.newPage();
    const errors = []; const outside = []; const headers = new Map(); const workers = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) outside.push(u); });
    page.on('response', (r) => { if (r.url().startsWith(origin)) headers.set(r.url().replace(origin, ''), r.headers()['content-security-policy'] ?? null); });
    page.on('worker', (w) => workers.push(w));
    await page.addInitScript(() => { window.__v = []; document.addEventListener('securitypolicyviolation', (e) => window.__v.push(`${e.violatedDirective} ${e.blockedURI}`)); });
    await page.goto(origin + '/');
    const meta = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    const files = readdirSync(dir);
    await page.locator('input[type=file]').nth(0).setInputFiles(join(dir, files.find((f) => f.startsWith('old.'))));
    await page.locator('input[type=file]').nth(1).setInputFiles(join(dir, files.find((f) => f.startsWith('new.'))));
    await page.getByRole('button', { name: 'Compare Files' }).click();
    await page.waitForSelector('main.results, [role=alert]', { timeout: 120000 });
    await page.waitForTimeout(300);
    const summary = (await page.locator('.summary').allTextContents()).join(' ').replace(/\s+/g, ' ').trim();
    const alert = (await page.locator('[role=alert]').allTextContents()).join(' ').trim();
    check(await page.locator('main.results').count() === 1 && !alert, `${kind} pair compares: ${summary || alert}`);
    const worker = [...headers.keys()].find((u) => /\/assets\/compare\.worker-.*\.js$/.test(u));
    check(headers.get('/') === meta, `${kind}: page header equals the meta tag`);
    check(worker && headers.get(worker) === meta, `${kind}: worker script ${worker} has the header`);
    check([...headers].every(([, h]) => h === meta), `${kind}: every response from our origin has the header (${headers.size})`);
    if (kind === 'picture') {
      const pictures = await page.locator('.pv__pane img').evaluateAll((imgs) => imgs.map((i) => i.complete && i.naturalWidth > 0 && i.src.startsWith('blob:')));
      check(pictures.length === 2 && pictures.every(Boolean), `picture: both pictures drawn from blob URLs (${pictures.length})`);
    }
    check(!errors.length, `${kind}: console errors: ${errors.length ? errors.join(' | ') : 'none'}`);
    check(!(await page.evaluate(() => window.__v)).length, `${kind}: policy violations on the page: none`);
    check(!outside.length, `${kind}: requests outside our origin: ${outside.length}`);
    const w = workers.find((x) => /compare\.worker/.test(x.url()));
    if (w) {
      const r = await w.evaluate(PROBE);
      // The reading engine is WebAssembly, so the policy allows it to compile (SPEC decision 159).
      // eval and new Function stay blocked: the policy does not allow them.
      check(r.wasm === 'compiled', `${kind}: worker WebAssembly compiles (the policy allows it, SPEC decision 159): ${r.wasm}`);
      check(r.eval.startsWith('EvalError'), `${kind}: worker eval blocked: ${r.eval}`);
      check(r.newFunction.startsWith('EvalError'), `${kind}: worker new Function blocked: ${r.newFunction}`);
      check(r.fetch.startsWith('TypeError'), `${kind}: worker fetch to another origin blocked: ${r.fetch}`);
    } else check(false, `${kind}: no comparison worker found`);
    await context.close();
  }
  check(hits.length === 0, `the other origin received ${hits.length} requests`);
} finally {
  await browser.close();
  await new Promise((r) => sink.close(r));
  await new Promise((r) => server.httpServer.close(r));
}
process.exitCode = failed ? 1 : 0;
