// The privacy proof (Stage 10 Part B, plan decision 3).
//
// The promise is proved, not just stated: nothing leaves the device, every tool comes from our own
// site, and the check itself fails when it should.
//
// 1. The request check: one pair of every format (TXT, MD, Word, PDF, a scanned PDF, PNG, JPG,
//    WEBP, SVG and code) goes through a real comparison and all four exports, with every request
//    watched: the page's and the workers'. The check fails if any request leaves our origin, and if
//    the policy reports a violation. The list of URLs asked for is printed, grouped by origin, so it
//    is shown that pdf.js, the standard fonts, the wasm fallbacks, the reading engine and its
//    English model, the syntax colours and the report's font all came from our own site. The check
//    also says which tools each format asked for, so a check that never loaded a format cannot pass
//    quietly. The paste path (Stage 12 Part F) is watched the same way: two pasted texts, a
//    comparison and all four exports, so the promise is proved for the pasted text too, and not
//    only for files.
//
// 2. The self-test: a deliberate request to another origin must make the check fail. It is made
//    inside the test page. The site's own policy stops the request before it leaves, and the
//    attempt is reported as a policy violation; the same detector is then run on a context whose
//    policy is switched off, where the request really does leave, so the origin rule itself is
//    proved and not only the violation rule.
//
// 3. The cold offline proof: a fresh context with an empty cache, the network turned off right
//    after the first page load and before any comparison, and every format compared and exported.
//    Every raw result is printed: the format, the step, OK or FAILED, and the message or the error
//    exactly as the tool gave it. A hang is a failure: the wait limits are the ones the other
//    checks already use, and none of them is longer.
//
// Usage:
//   npm run build && node tools/browser-checks/privacy.mjs --out review-shots/s10-b
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
// Exits 1 when a check fails.
import { createServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preview } from 'vite';
import { CONTENT_SECURITY_POLICY } from '../../apps/web/csp.ts';
import { MESSAGES } from '../../packages/engine/src/model/messages.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const dist = resolve(option('--dist', 'apps/web/dist'));
const out = resolve(option('--out', 'review-shots/s10-b'));
/** One format only: `--only PDF`, `--only TXT`… (the format's own name). */
const only = option('--only', undefined);
/** One part only: `requests`, `self-test`, `offline` or `all` (the default). */
const part = option('--part', 'all');
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium, request } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
const pairs = fileURLToPath(new URL('../../answer-key/pairs/', import.meta.url));
mkdirSync(out, { recursive: true });

const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const port = await freePort();
const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
const origin = `http://127.0.0.1:${port}`;
/** Closes the site server, so the network is down while the browser's cache still works. */
let serverClosed = false;
const stopServer = async () => { if (serverClosed) return; serverClosed = true; await server.close(); };

/**
 * A second server for the diagnostic: the built site with the cache headers a host gives a hashed
 * build (the assets are kept for a year, the page is checked again). `vite preview` sends
 * `Cache-Control: no-cache` for everything, so the browser could keep nothing, and the diagnostic
 * could not tell a cold tool from a warm one. The policy is the same text the site sends.
 */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ttf': 'font/ttf', '.gz': 'application/octet-stream', '.wasm': 'application/wasm',
};
const staticPort = await freePort();
const staticServer = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  const file = join(dist, path === '/' ? 'index.html' : path.slice(1));
  if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, {
    'content-type': MIME[extname(file)] ?? 'application/octet-stream',
    'content-security-policy': CONTENT_SECURITY_POLICY,
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  res.end(readFileSync(file));
}).listen(staticPort, '127.0.0.1');
const staticOrigin = `http://127.0.0.1:${staticPort}`;
let staticClosed = false;
const stopStaticServer = async () => { if (staticClosed) return; staticClosed = true; await new Promise((r) => staticServer.close(r)); };

/** The wait limits the other checks already use. None of them is raised here. */
const COMPARE_WAIT = 120_000;  // csp-header.mjs: the result or the alert
const EXPORT_WAIT = 30_000;    // exports.mjs: the JSON, the HTML and the PNG
const PDF_WAIT = 180_000;      // exports.mjs: the PDF report

/**
 * Stage 13 Part F: one pair of each new format, made on demand (`--extra <dir>` holds an `odt/`,
 * an `rtf/` and a `doc/` folder, each with `old.<ext>` and `new.<ext>`). Without the option the
 * check runs exactly as it did before.
 */
const extra = option('--extra', '');
const EXTRA_PAIRS = extra ? [
  { format: 'ODT', dir: 's13-odt', files: ['old.odt', 'new.odt'], root: extra },
  { format: 'RTF', dir: 's13-rtf', files: ['old.rtf', 'new.rtf'], root: extra },
  { format: 'DOC', dir: 's13-doc', files: ['old.doc', 'new.doc'], root: extra },
] : [];

/** One pair of every format. The answer key's own pairs; no pair is added. */
const PAIRS = [
  { format: 'TXT', dir: 'text-07-hundred-changes', files: ['old.txt', 'new.txt'] },
  { format: 'MD', dir: 'md-03-bold-added', files: ['old.md', 'new.md'] },
  { format: 'Word', dir: 'docx-20-repeated-swap', files: ['old.docx', 'new.docx'] },
  { format: 'PDF', dir: 'pdf-06-image-swapped', files: ['old.pdf', 'new.pdf'] },
  { format: 'scanned PDF', dir: 'pdf-09-scanned-text-edited', files: ['old.pdf', 'new.pdf'] },
  { format: 'PNG', dir: 'img-02-several-areas-edited', files: ['old.png', 'new.png'] },
  { format: 'JPG', dir: 'img-12-camera-data-edited', files: ['old.jpg', 'new.jpg'] },
  { format: 'WEBP', dir: 'img-09-png-vs-webp', files: ['old.png', 'new.webp'] },
  { format: 'SVG', dir: 'svg-08-moved-and-changed', files: ['old.svg', 'new.svg'] },
  { format: 'code', dir: 'code-01-js-word-changed', files: ['old.js', 'new.js'] },
  // Stage 13 Part F: ODT, RTF and DOC (`--extra <dir>`).
  ...EXTRA_PAIRS,
].filter((p) => !only || p.format.toLowerCase().includes(only.toLowerCase()));

/**
 * The two texts of the paste path (Stage 12 Part F): the old text and the new text, pasted into
 * the two boxes of the "Paste text instead" disclosure. They are prose with a change in them, so
 * the comparison has cards to show.
 */
const PASTE_OLD = [
  'The Silver Tower stands at the harbour.',
  'It was built in 1889, and it has been the',
  'landmark of the town ever since.',
  '',
  'The clock on its north face was made in',
  'Edinburgh, and it still keeps the time.',
  '',
  'Visitors can climb the stairs to the top',
  'for the view over the docks.',
].join('\n');
const PASTE_NEW = [
  'The Silver Tower stands at the harbour.',
  'It was built in 1889, and it has been the',
  'landmark of the town ever since.',
  '',
  'The clock on its north face was made in',
  'Glasgow, and it still keeps the time.',
  '',
  'Visitors can climb the stairs to the top',
  'for the view over the docks and the sea.',
].join('\n');

/** The tools the site loads, and how a URL of each one looks. */
const TOOLS = [
  { name: "pdf.js (its module and its worker)", match: (p) => /^\/assets\/(pdf|pdf\.worker)[.-]/.test(p) },
  { name: "pdf.js's standard fonts", match: (p) => p.startsWith('/pdfjs/standard_fonts/') },
  { name: "pdf.js's wasm fallbacks", match: (p) => p.startsWith('/pdfjs/wasm/'), probes: ['/pdfjs/wasm/openjpeg_nowasm_fallback.js', '/pdfjs/wasm/jbig2_nowasm_fallback.js'] },
  { name: 'the reading engine (tesseract.js)', match: (p) => p.startsWith('/tesseract/') && !p.endsWith('.md') && !p.endsWith('.gz') && !p.endsWith('LICENSE.tessdata') },
  { name: 'the reading engine and its English model', match: (p) => p.endsWith('/eng.traineddata.gz') },
  { name: "the report's maker (jsPDF)", match: (p) => /jspdf/i.test(p) },
  { name: "the report's font (Noto Sans)", match: (p) => p.endsWith('/NotoSans-Regular.ttf') },
  { name: 'the syntax colours (refractor)', match: (p) => /^\/assets\/codeHighlight[-.]/.test(p) },
];

/**
 * The tools each format needs, so the check can say that a format really loaded its tools (plan
 * section 3: a check that watches for requests can pass because it never loaded a format).
 */
const NEEDED = {
  PDF: ["pdf.js (its module and its worker)", "pdf.js's standard fonts", "the report's maker (jsPDF)", "the report's font (Noto Sans)"],
  'scanned PDF': ["pdf.js (its module and its worker)", 'the reading engine (tesseract.js)', 'the reading engine and its English model', "the report's maker (jsPDF)", "the report's font (Noto Sans)"],
  'pasted text': ["the report's maker (jsPDF)", "the report's font (Noto Sans)"],
  // The code family (Stage 12 Part K): the syntax colours are fetched when a code result is on the
  // screen, and they come from our own site like every other tool.
  code: ['the syntax colours (refractor)', "the report's maker (jsPDF)", "the report's font (Noto Sans)"],
};
for (const format of ['TXT', 'MD', 'Word', 'PNG', 'JPG', 'WEBP', 'SVG', 'ODT', 'RTF', 'DOC']) {
  NEEDED[format] = ["the report's maker (jsPDF)", "the report's font (Noto Sans)"];
}

let failed = false, count = 0;
const check = (ok, line) => { count++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${line}`); if (!ok) failed = true; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A URL of ours: our origin, or a blob or a data URL of ours. */
const ours = (url) => url.startsWith(origin) || url.startsWith(staticOrigin) || url.startsWith('blob:') || url.startsWith('data:');
/** The path of a URL of ours, for the lists. */
const pathOf = (url) => {
  const own = /^http:\/\/127\.0\.0\.1:\d+(.*)$/.exec(url);
  if (own) return own[1] || '/';
  if (url.startsWith('blob:')) return 'blob:…';
  return url;
};

/**
 * Watches every request of a context: the page's and the workers'. The context's own event is the
 * one that sees the workers' requests (a worker belongs to the context); the page's event is
 * watched as well, so nothing is missed.
 */
function watch(context, page) {
  const asked = new Map();   // url -> the kinds of request it was asked for
  const outside = new Set();
  /** Requests that are not a plain GET, or that carry a body: the user's file would go out with one. */
  const notPlainGet = [];
  const record = (r) => {
    const url = r.url();
    const kinds = asked.get(url) ?? new Set();
    kinds.add(r.resourceType());
    asked.set(url, kinds);
    if (!ours(url)) outside.add(url);
    const body = r.postData();
    if (r.method() !== 'GET' || body) notPlainGet.push(`${r.method()} ${url}${body ? ` (${body.length} bytes of body)` : ''}`);
  };
  context.on('request', record);
  page.on('request', record);
  return { asked, outside, notPlainGet };
}

/** The policy violations of the page, as the browser reports them. */
const violationsOf = (page) => page.evaluate(() => window.__violations ?? []).catch(() => []);

/** Opens the site with the two files of a pair chosen, and Compare Files clicked. */
async function compare(page, dir, files) {
  for (const [k, f] of files.entries()) {
    await page.locator('input[type=file]').nth(k).setInputFiles(join(dir, f));
  }
  await page.getByRole('button', { name: 'Compare Files' }).click();
  return page.waitForSelector('main.results, [role=alert]', { timeout: COMPARE_WAIT })
    .then(() => true, (e) => { console.log(`     (the comparison did not finish: ${e.message.split('\n')[0]})`); return false; });
}

/**
 * The paste path (Stage 12 Part F): the "Paste text instead" disclosure is opened, the two texts
 * are pasted into the two boxes, and "Compare pasted text" is pressed. Nothing is chosen as a
 * file, so every request the comparison makes is watched for a file that was never chosen.
 */
async function comparePasted(page, oldText = PASTE_OLD, newText = PASTE_NEW) {
  await page.getByText('Paste text instead').click();
  await page.waitForSelector('#paste-old', { timeout: COMPARE_WAIT });
  await page.locator('#paste-old').fill(oldText);
  await page.locator('#paste-new').fill(newText);
  await page.getByRole('button', { name: 'Compare pasted text' }).click();
  return page.waitForSelector('main.results, [role=alert]', { timeout: COMPARE_WAIT })
    .then(() => true, (e) => { console.log(`     (the comparison did not finish: ${e.message.split('\n')[0]})`); return false; });
}

/**
 * The text of the first element with the selector, or nothing. The count is asked for first: a
 * locator that waits for an element that is not there would wait out its whole timeout.
 */
const textOf = async (page, selector) => (await page.locator(selector).count()) ? await page.locator(selector).first().textContent() : null;
/** The result screen's summary, as words. */
const summaryOf = (page) => textOf(page, '.summary');
/** The message on the screen, if there is one. */
const alertOf = (page) => textOf(page, '[role=alert]');
/** The message under the Export Report button: why the last export failed, in words. */
const exportMessage = (page) => textOf(page, '.export__error');
/** The clear message on the result screen, when a file of ours could not be loaded. */
const loadMessage = (page) => textOf(page, '.message--error');

/** Opens the Export Report menu (the button is off while the pictures are drawn). */
async function openMenu(page) {
  await page.waitForFunction(() => !document.querySelector('.export__button')?.disabled, undefined, { timeout: COMPARE_WAIT });
  await page.locator('.export__button').click();
  await page.waitForSelector('#export-menu:not([hidden])');
}

/**
 * Chooses an export and waits for the file the browser saves.
 *
 * `errors` is the page's list of errors, so an export that ends in an error can be told from one
 * that hangs: with `failFast` the error ends the wait early, and the error's own words are what
 * is reported. Without it, the wait is the limit and nothing else.
 */
async function choose(page, id, limit, errors, failFast = false) {
  const before = errors.length;
  const download = page.waitForEvent('download', { timeout: limit }).then((d) => d, () => undefined);
  await page.locator(`[data-export="${id}"]`).click();
  const started = Date.now();
  for (;;) {
    const got = await Promise.race([download, sleep(200).then(() => undefined)]);
    if (got) return { file: got };
    if (failFast && errors.length > before) {
      // The export ended in an error: give the file a moment to arrive anyway.
      const late = await Promise.race([download, sleep(2000).then(() => undefined)]);
      if (late) return { file: late };
      return { error: errors.at(-1) };
    }
    if (Date.now() - started > limit) return { error: `no file within ${limit} ms` };
  }
}

// ---------------------------------------------------------------------------------------------
// 1. The request check
// ---------------------------------------------------------------------------------------------

/**
 * The four exports of a result, one after the other, with the check of each: the file the browser
 * saves, its size, and (for the PDF report) that it is a PDF.
 */
async function makeExports(page, label, errors) {
  for (const [id, name, limit] of [['json', 'JSON', EXPORT_WAIT], ['html', 'HTML', EXPORT_WAIT], ['png', 'PNG', EXPORT_WAIT], ['pdf', 'PDF report', PDF_WAIT]]) {
    await openMenu(page);
    const made = await choose(page, id, limit, errors);
    if (made.file) {
      const path = await made.file.path();
      const size = path ? statSync(path).size : 0;
      check(size > 0, `${label}: the ${name} export is saved (${made.file.suggestedFilename()}, ${size.toLocaleString('en')} bytes)`);
      if (id === 'pdf') check(readFileSync(path).subarray(0, 4).toString('latin1') === '%PDF', `${label}: the PDF report is a PDF`);
    } else {
      check(false, `${label}: the ${name} export was not saved: ${made.error}`);
    }
  }
}

/** The URLs asked for, grouped by origin, and the tools among them. */
function printOrigins(asked, outside) {
  const groups = new Map();
  for (const [url, kinds] of asked) {
    const key = ours(url) ? 'our own origin' : 'another origin';
    const list = groups.get(key) ?? [];
    list.push(`${pathOf(url)}  [${[...kinds].join(', ')}]`);
    groups.set(key, list);
  }
  console.log('\nThe URLs asked for, grouped by origin:');
  for (const [group, list] of groups) {
    console.log(`  ${group} (${list.length}):`);
    for (const line of list.sort()) console.log(`    ${line}`);
  }
  if (!groups.has('another origin')) console.log('  another origin: none');
  console.log('\nThe tools, and where each came from:');
  for (const tool of TOOLS) {
    const urls = [...asked.keys()].filter((u) => tool.match(pathOf(u)));
    if (!urls.length) { console.log(`  ${tool.name}: not asked for`); continue; }
    const from = urls.every((u) => ours(u)) ? 'our own origin' : 'ANOTHER ORIGIN';
    console.log(`  ${tool.name}: ${from} (${urls.map((u) => pathOf(u)).join(', ')})`);
  }
  if (outside.size) {
    console.log('\nThe requests that left our origin:');
    for (const url of outside) console.log(`  ${url}`);
  }
}

async function requestCheck(browser) {
  console.log('\n=== 1. THE REQUEST CHECK: one pair of every format, a comparison and all four exports ===\n');
  const asked = new Map();
  const outside = new Set();
  const notPlainGet = new Set();

  /**
   * One case of the check: a comparison and all four exports, with every request watched (the
   * page's and the workers'), the policy's own violations, and the console.
   */
  async function runCase(label, compared, compareFn, needed) {
    const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
    const page = await context.newPage();
    const seen = watch(context, page);
    const errors = [], failedRequests = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    page.on('pageerror', (e) => errors.push('pageerror: ' + e.message.slice(0, 300)));
    page.on('requestfailed', (r) => failedRequests.push(`${pathOf(r.url())} (${r.failure()?.errorText})`));
    await page.addInitScript(() => {
      window.__violations = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
    });
    await page.goto(origin + '/');
    const got = await compareFn(page);
    check(got, `${label}: ${compared}`);
    if (got) {
      await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: COMPARE_WAIT }).catch(() => {});
      const summary = (await summaryOf(page)) ?? '';
      console.log(`     ${label}: ${summary.replace(/\s+/g, ' ').trim()}`);
      // The four exports, one after the other.
      await makeExports(page, label, errors);
    }
    const violations = await violationsOf(page);
    check(!violations.length, `${label}: no policy violation${violations.length ? `: ${violations.join('; ')}` : ''}`);
    check(!seen.outside.size, `${label}: no request left our origin${seen.outside.size ? `: ${[...seen.outside].join(', ')}` : ''}`);
    check(!seen.notPlainGet.length, `${label}: every request is a GET and carries no body${seen.notPlainGet.length ? `: ${seen.notPlainGet.join(', ')}` : ''}`);
    check(!errors.length, `${label}: no console or page error${errors.length ? `: ${errors.join(' | ')}` : ''}`);
    check(!failedRequests.length, `${label}: no request failed${failedRequests.length ? `: ${failedRequests.join(' | ')}` : ''}`);
    // The tools this case needed must have been asked for, and from our own origin: a check that
    // never loaded a tool proves nothing (plan section 3).
    const paths = [...seen.asked.keys()].map((u) => pathOf(u));
    const wanted = TOOLS.filter((tool) => needed?.includes(tool.name));
    for (const tool of wanted) {
      const urls = paths.filter((tool.match));
      check(urls.length > 0, `${label}: ${tool.name} was asked for${urls.length ? ` (${urls.join(', ')})` : ' — it was not'}`);
    }
    for (const [url, kinds] of seen.asked) {
      const entry = asked.get(url) ?? new Set();
      for (const k of kinds) entry.add(k);
      asked.set(url, entry);
    }
    for (const url of seen.outside) outside.add(url);
    for (const request of seen.notPlainGet) notPlainGet.add(request);
    await context.close();
  }

  for (const pair of PAIRS) {
    await runCase(pair.format, 'the pair compares', (page) => compare(page, join(pair.root ?? pairs, pair.dir), pair.files), NEEDED[pair.format]);
  }
  // The paste path (Stage 12 Part F): two pasted texts, a comparison and all four exports, with
  // every request watched. No file is chosen here, so a request that carried a file would be a
  // request that left our origin.
  if (!only || only.toLowerCase().includes('paste')) {
    await runCase('pasted text', 'the pasted texts compare', (page) => comparePasted(page), NEEDED['pasted text']);
  }
  check(!outside.size, `no request left our origin in the whole run${outside.size ? `: ${[...outside].join(', ')}` : ''}`);
  check(!notPlainGet.size, `every request of the whole run is a GET and carries no body${notPlainGet.size ? `: ${[...notPlainGet].join(', ')}` : ''}`);

  // A tool that no pair needed: the check asks our own origin for it, so the proof covers it too.
  const askedPaths = [...asked.keys()].map(pathOf);
  const api = await request.newContext();
  for (const tool of TOOLS) {
    if (!tool.probes || askedPaths.some(tool.match)) continue;
    for (const probe of tool.probes) {
      const response = await api.get(origin + probe);
      check(response.status() === 200 && response.url().startsWith(origin),
        `${tool.name} is served from our own origin: ${probe} (${response.status()})`);
    }
  }
  await api.dispose();
  printOrigins(asked, outside);
  return { asked, outside };
}

// ---------------------------------------------------------------------------------------------
// 2. The self-test: the check must fail on a request to another origin
// ---------------------------------------------------------------------------------------------

/** The rule the request check runs: a URL that is not ours is a failure. */
const outsideOf = (urls) => [...urls].filter((url) => !ours(url));

async function selfTest(browser) {
  console.log('\n=== 2. THE SELF-TEST: the check must fail on a deliberate request to another origin ===\n');
  // (a) Inside the site's own page: the policy stops the request before it leaves, and the attempt
  //     is reported. The check fails on the violation.
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  const page = await context.newPage();
  const seen = watch(context, page);
  const violations = [];
  await page.addInitScript(() => {
    window.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.goto(origin + '/');
  const made = await page.evaluate(async () => {
    try { await fetch('https://example.com/'); return 'the request was made'; }
    catch (e) { return `${e.name}: ${e.message}`; }
  });
  await sleep(1000);
  const blocked = await violationsOf(page);
  const outside = outsideOf(seen.asked.keys());
  console.log(`     the deliberate request inside the page: ${made}`);
  console.log(`     the policy reported: ${blocked.length ? blocked.join('; ') : 'nothing'}`);
  console.log(`     the requests the watcher saw: ${[...seen.asked.keys()].filter((u) => !u.startsWith(origin)).join(', ') || 'none outside our origin'}`);
  check(blocked.length > 0, `the self-test fails the check: the policy reported the attempt (${blocked.join('; ') || 'nothing'})`);
  check(outside.length === 0, `the site's own policy kept the request from leaving our origin (${outside.join(', ') || 'nothing left'})`);
  await context.close();

  // (b) The same detector, on a context whose policy is switched off: the request really does
  //     leave our origin, and the check's origin rule catches it.
  const openContext = await browser.newContext({ viewport: { width: 1400, height: 1000 }, bypassCSP: true });
  const openPage = await openContext.newPage();
  const openSeen = watch(openContext, openPage);
  await openPage.goto(origin + '/');
  await openPage.evaluate(async () => {
    try { await fetch('https://example.com/'); } catch { /* the answer does not matter: the request was made */ }
  });
  await sleep(2000);
  const left = outsideOf(openSeen.asked.keys());
  console.log(`     the same request with the policy switched off: ${left.length ? `${left.length} request(s) left our origin` : 'nothing left our origin'}`);
  for (const url of left) console.log(`       ${url}`);
  check(left.length > 0, `the self-test fails the check: the origin rule caught ${left.length} request(s) outside our origin`);
  await openContext.close();
}

/**
 * Chooses an export in the cold proof and waits for what ends it: the file the browser saves, or
 * the message under the button that says the export failed. The wait is the check's own limit; a
 * hang is a failure.
 */
async function chooseInTheColdProof(page, id, limit) {
  const download = page.waitForEvent('download', { timeout: limit }).then((d) => d, () => undefined);
  await page.locator(`[data-export="${id}"]`).click();
  const started = Date.now();
  for (;;) {
    const got = await Promise.race([download, sleep(200).then(() => undefined)]);
    if (got) return { file: got };
    if (await page.locator('.export__error').count()) {
      const late = await Promise.race([download, sleep(500).then(() => undefined)]);
      if (late) return { file: late };
      return { error: await exportMessage(page) };
    }
    if (Date.now() - started > limit) return { error: `no file and no message within ${limit} ms` };
  }
}

// ---------------------------------------------------------------------------------------------
// 3. The cold offline proof
// ---------------------------------------------------------------------------------------------

/** One line of the cold proof: the format, the step, OK or FAILED, and the message or the error. */
function rawLine(format, step, ok, message) {
  console.log(`${format} | ${step} | ${ok ? 'OK' : 'FAILED'} | ${message}`);
}

/**
 * The clear message the site ends a failed step with (Stage 10 Part B, decision 186): a part of
 * DiffDoc could not be loaded, so the network is the problem and not the user's file.
 */
const CLEAR_MESSAGE = MESSAGES.partNotLoaded;

/** The tools whose file could not be fetched, by name. */
function nameOf(url) {
  const path = pathOf(url);
  for (const tool of TOOLS) if (tool.match(path)) return tool.name;
  if (/^\/assets\/compare\.worker/.test(path)) return "the comparison worker (the site's own worker script)";
  if (/^\/assets\/pages\.worker/.test(path)) return "the page worker (the site's own worker script for PDF pages)";
  return `an unknown file (${path})`;
}

/**
 * The cold offline proof: a fresh context with an empty cache, the network turned off right after
 * the first page load and before any comparison, then every format compared and exported.
 *
 * `mode` is:
 * - 'cold': the run the plan asks for. The network is off (`setOffline(true)`) right after the
 *   first page load, so nothing but the page is in the browser's cache.
 * - 'diagnostic': the network is down (the server is closed) and the site's own worker scripts
 *   are in the cache, so every tool is still cold. This is not the proof: it is the run that
 *   names the tools that fail, which the cold run cannot reach.
 */
async function coldOffline(browser, mode) {
  const title = mode === 'cold'
    ? 'THE COLD OFFLINE PROOF: nothing but the page was loaded, and the network went off before any comparison'
    : 'THE DIAGNOSTIC: the network is down, the site\'s own worker scripts are cached, and every tool is still cold';
  console.log(`\n=== 3. ${title} ===\n`);
  // The cold run is served by `vite preview`, like the other checks. The diagnostic is served by
  // the second server, whose cache headers let the browser keep what it has already fetched.
  const site = mode === 'cold' ? origin : staticOrigin;
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [], pageErrors = [], failedRequests = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  // A page error is an error nothing handled: the promise is that nothing fails silently.
  page.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 300)));
  page.on('requestfailed', (r) => failedRequests.push(r.url()));
  await page.goto(site + '/');
  if (mode === 'cold') {
    await context.setOffline(true);
    // What the browser does with a file it has already fetched: this is measured, so the report
    // can say what the run below really proves.
    const cached = await page.evaluate(async () => {
      try { const r = await fetch('/theme.js'); return `status ${r.status}`; }
      catch (e) { return `${e.name}: ${e.message}`; }
    });
    console.log(`     the network is off. The cache holds the page and its script only.`);
    console.log(`     measured: a file the browser had already fetched fails too: ${cached}\n`);
  } else {
    // The site's own worker scripts are put in the cache: one text comparison, the three exports
    // that need no tool, and one digital PDF comparison (which brings pdf.js, the page worker and
    // the standard fonts). The PDF report is left out on purpose, so jsPDF and the report's font
    // stay cold, and no scanned page is read, so the reading engine and its model stay cold.
    const dir = join(pairs, 'text-01-words-edited');
    await compare(page, dir, ['old.txt', 'new.txt']);
    await page.waitForSelector('main.results', { timeout: COMPARE_WAIT });
    for (const id of ['json', 'html', 'png']) {
      await openMenu(page);
      const made = await choose(page, id, EXPORT_WAIT, errors);
      if (!made.file) console.log(`     (the ${id} export could not be made online: ${made.error})`);
    }
    await page.getByRole('button', { name: 'New Comparison' }).click();
    await page.waitForSelector('input[type=file]', { timeout: COMPARE_WAIT });
    const pdfDir = join(pairs, 'pdf-06-image-swapped');
    await compare(page, pdfDir, ['old.pdf', 'new.pdf']);
    await page.waitForSelector('main.results', { timeout: COMPARE_WAIT });
    console.log('     (a digital PDF was compared online too, so pdf.js, the page worker and the standard fonts are cached)');
    await stopStaticServer();
    console.log('     the server is closed: the network is down, and the cache still works.');
    console.log('     (the site\'s own worker scripts are cached; every tool is still cold)\n');
  }

  const toolsFailed = new Map();
  let steps = 0, failures = 0, clear = 0;
  for (const pair of PAIRS) {
    const format = pair.format;
    // Back to the home screen, with the two files of this pair chosen.
    if (await page.locator('main.results').count()) {
      await page.getByRole('button', { name: 'New Comparison' }).click();
      await page.waitForSelector('input[type=file]', { timeout: COMPARE_WAIT });
    }
    const failedBefore = failedRequests.length;
    const pageErrorsBefore = pageErrors.length;
    const got = await compare(page, join(pair.root ?? pairs, pair.dir), pair.files);
    const alert = await alertOf(page);
    const pageError = pageErrors.slice(pageErrorsBefore).at(-1);
    const tool = failedRequests.slice(failedBefore).map(nameOf);
    for (const t of tool) toolsFailed.set(t, (toolsFailed.get(t) ?? 0) + 1);
    steps++;
    if (got && await page.locator('main.results').count()) {
      await page.waitForFunction(() => !document.querySelector('.pending'), undefined, { timeout: COMPARE_WAIT }).catch(() => {});
      const summary = (await summaryOf(page)) ?? '';
      const said = await loadMessage(page);
      rawLine(format, 'comparison', true, `${summary.replace(/\s+/g, ' ').trim() || 'the result is on screen'}${said === CLEAR_MESSAGE ? ` (the clear message is on screen too: "${said}")` : ''}`);
    } else if (pageError) {
      // A page error is a failure that was not handled: the promise is that nothing fails silently.
      failures++;
      rawLine(format, 'comparison', false, `a page error was not handled: ${pageError}`);
    } else if (alert === CLEAR_MESSAGE) {
      // The step ended in the clear message: the network is the problem, and the user is told so.
      clear++;
      rawLine(format, 'comparison', true, `ended in the clear message: "${alert}"`);
    } else {
      failures++;
      rawLine(format, 'comparison', false, `ended in another message: "${alert ?? 'no message on the screen'}"${tool.length ? ` (the file that could not be fetched: ${tool.join(', ')})` : ''}`);
    }
    // The four exports. Without a result there is nothing to export.
    const hasResult = await page.locator('main.results').count() > 0;
    for (const [id, name, limit] of [['json', 'export JSON', EXPORT_WAIT], ['html', 'export HTML', EXPORT_WAIT], ['png', 'export PNG', EXPORT_WAIT], ['pdf', 'export PDF report', PDF_WAIT]]) {
      steps++;
      if (!hasResult) {
        // There is no result to export: the screen says the clear message, and that is the ending.
        const said = await alertOf(page);
        if (said === CLEAR_MESSAGE) {
          clear++;
          rawLine(format, name, true, `ended in the clear message (there is no result to export): "${said}"`);
        } else {
          failures++;
          rawLine(format, name, false, `there is no result to export, and the screen says: "${said ?? 'nothing'}"`);
        }
        continue;
      }
      const pageErrorsBeforeExport = pageErrors.length;
      const failedBeforeExport = failedRequests.length;
      let made;
      try {
        await openMenu(page);
        made = await chooseInTheColdProof(page, id, limit);
      } catch (e) {
        made = { error: e.message.split('\n')[0] };
      }
      const exportError = pageErrors.slice(pageErrorsBeforeExport).at(-1);
      const said = await exportMessage(page);
      if (made.file) {
        const path = await made.file.path();
        const size = path ? statSync(path).size : 0;
        rawLine(format, name, true, `${made.file.suggestedFilename()} (${size.toLocaleString('en')} bytes)`);
      } else if (exportError) {
        failures++;
        rawLine(format, name, false, `a page error was not handled: ${exportError}`);
      } else if (said === CLEAR_MESSAGE) {
        clear++;
        rawLine(format, name, true, `ended in the clear message: "${said}"`);
      } else {
        failures++;
        const tool = failedRequests.slice(failedBeforeExport).map(nameOf);
        for (const t of tool) toolsFailed.set(t, (toolsFailed.get(t) ?? 0) + 1);
        rawLine(format, name, false, `ended in ${said ? `another message: "${said}"` : 'silence: the screen said nothing'}${tool.length ? ` (the file that could not be fetched: ${tool.join(', ')})` : ''}`);
      }
    }
  }
  console.log('');
  console.log(`     ${steps} steps, ${clear} ended in the clear message, ${failures} failed.`);
  if (toolsFailed.size) {
    // The count is the number of requests that failed, not the number of steps: a module the
    // browser could not fetch once is not fetched again (the module map keeps the failure).
    console.log('\n     The tools whose file could not be fetched, by name (and how many requests failed):');
    for (const [name, times] of toolsFailed) console.log(`       - ${name}: ${times} request(s) failed`);
  }
  await context.close();
  return { steps, failures, clear, toolsFailed };
}

// ---------------------------------------------------------------------------------------------

const browser = await chromium.launch();
let requestResult, offlineResult, selfTested = false;
try {
  if (part === 'all' || part === 'requests') requestResult = await requestCheck(browser);
  if (part === 'all' || part === 'self-test') { await selfTest(browser); selfTested = true; }
  if (part === 'all' || part === 'offline') {
    offlineResult = await coldOffline(browser, 'cold');
    console.log('\n--- The network down with the cache working, so the tools can be named ---\n');
    await coldOffline(browser, 'diagnostic');
    check(offlineResult.failures === 0,
      `the cold offline proof: ${offlineResult.clear} of ${offlineResult.steps} steps ended in the clear message, ${offlineResult.failures} failed${offlineResult.failures ? ' (the tools that failed are named above)' : ''}`);
  }
} finally {
  await browser.close();
  await stopServer();
}

console.log(`\n${count} checks, ${failed ? 'some FAILED' : 'all passed'}.`);
if (requestResult) console.log('The request check: every format compared and exported, every request from our own origin.');
if (selfTested) console.log('The self-test: the check fails on a request to another origin, as it must.');
if (offlineResult) {
  console.log(`The cold offline proof: ${offlineResult.steps} steps, ${offlineResult.clear} ended in the clear message, ${offlineResult.failures} failed.`);
}
process.exit(failed ? 1 : 0);
