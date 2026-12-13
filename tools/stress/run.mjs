// The stress suite of Stage 10 Part C3: hostile inputs of every format, made from a fixed seed.
//
// The suite is run by hand before a release (Stage 11's release checklist). It is NOT part of
// npm run check, and it is not part of the answer key.
//
// Two modes:
//   node tools/stress/run.mjs --mode node      # every case, through the engine, in a child process
//   node tools/stress/run.mjs --mode browser  # a smaller sample, through the built site
//
// With --minutes N the suite keeps making NEW cases from the seed (more mutations, random
// bytes and random lengths) until N minutes have passed, so the suite really runs for its
// time. The number of cases is printed with the summary.
//
// The rule for every case (plan decision 4): it ends in a clear message of ours (messages.ts) or in
// a correct result, inside a time limit of 120 s and a memory limit of 1 GB (the child process
// runs with --max-old-space-size=1024). A crash, a hang, an out-of-memory and an error that is not
// one of our messages are FAILs.
//
// The seed is printed with every run, so a failing case can be made again:
//   node tools/stress/run.mjs --mode node --seed 12345 --only png
//
// Usage:
//   npm run build && node tools/stress/run.mjs --mode node
//   npm run build && node tools/stress/run.mjs --mode browser
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs (README.md).
import { createServer as createNetServer } from 'node:net';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { preview } from 'vite';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const mode = option('--mode', 'node');
const seed = Number(option('--seed', '20261118'));
const only = option('--only', undefined);
/** How long a case may take, in seconds. */
const timeLimit = Number(option('--seconds', '120'));
/** How long the suite runs, in minutes. 0 means the fixed set of cases. */
const minutes = Number(option('--minutes', '0'));
/** Where the cases are written, and where a failing case is kept. */
const casesDir = resolve(option('--cases', '/tmp/dd-test/stress-cases'));
const failsDir = resolve(option('--fails', '/tmp/dd-test/stress-fails'));
mkdirSync(casesDir, { recursive: true });
mkdirSync(failsDir, { recursive: true });

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const keyPairs = join(ROOT, 'answer-key/pairs');

/** A random number generator that is the same every time (mulberry32). */
function rng(seedValue) {
  let a = seedValue >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The small valid file of every format that the cases are made from. */
const SOURCES = [
  { format: 'TXT', dir: 'text-01-words-edited', old: 'old.txt', new: 'new.txt' },
  { format: 'MD', dir: 'md-01-list-reordered', old: 'old.md', new: 'new.md' },
  { format: 'Word', dir: 'docx-01-text-edited', old: 'old.docx', new: 'new.docx' },
  { format: 'PDF', dir: 'pdf-01-text-edited', old: 'old.pdf', new: 'new.pdf' },
  { format: 'PNG', dir: 'img-01-one-area-edited', old: 'old.png', new: 'new.png' },
  { format: 'JPG', dir: 'img-04-resaved-jpg', old: 'old.jpg', new: 'new.jpg' },
  { format: 'WEBP', dir: 'img-09-png-vs-webp', old: 'old.png', new: 'new.webp' },
  { format: 'SVG', dir: 'svg-01-colour-changed', old: 'old.svg', new: 'new.svg' },
];

/** The mutations: every one of them makes a file that is broken in its own way. */
const MUTATIONS = ['flip', 'cut', 'repeat', 'junk', 'zip-entry', 'header-number', 'random'];

function flipBytes(bytes, random, max = 8) {
  const out = Buffer.from(bytes);
  const count = 1 + Math.floor(random() * max);
  for (let i = 0; i < count; i++) {
    const at = Math.floor(random() * out.length);
    out[at] = out[at] ^ (1 << Math.floor(random() * 8));
  }
  return out;
}

function cutFile(bytes, random) {
  const out = Buffer.from(bytes);
  return out.subarray(0, Math.floor(random() * out.length));
}

function repeatPart(bytes, random, from = 200, to = 1000) {
  const out = Buffer.from(bytes);
  if (out.length < 4) return out;
  const start = Math.floor(random() * (out.length - 2));
  const end = start + 1 + Math.floor(random() * Math.min(64, out.length - start));
  const part = out.subarray(start, end);
  const times = from + Math.floor(random() * (to - from));
  return Buffer.concat([out, Buffer.concat(Array.from({ length: times }, () => part))]);
}

function insertJunk(bytes, random, size = 32) {
  const out = Buffer.from(bytes);
  const junk = Buffer.from(Array.from({ length: size }, () => Math.floor(random() * 256)));
  const at = Math.floor(random() * (out.length + 1));
  return Buffer.concat([out.subarray(0, at), junk, out.subarray(at)]);
}

/** A zip entry's name is written over another entry's name: the entries disagree. */
function swapZipEntry(bytes, random) {
  const out = Buffer.from(bytes);
  const starts = [];
  let at = 0;
  while (at < out.length - 4) {
    if (out.readUInt32LE(at) === 0x04034b50) {
      starts.push(at);
      at += 30 + out.readUInt16LE(at + 26) + out.readUInt16LE(at + 28);
    } else at++;
  }
  if (starts.length < 2) return flipBytes(bytes, random);
  const first = starts[0];
  const nameLen = out.readUInt16LE(first + 26);
  const name = out.subarray(first + 30, first + 30 + nameLen);
  const second = starts[1];
  const at2 = second + 30;
  if (at2 + name.length > out.length) return flipBytes(bytes, random);
  name.copy(out, at2);
  return out;
}

/** A number in a header is changed: the size or the count the file declares. */
function changeHeaderNumber(bytes, random) {
  const out = Buffer.from(bytes);
  const at = Math.floor(random() * Math.max(1, out.length - 4));
  out.writeUInt16LE(Math.floor(random() * 0xffff), at);
  return out;
}

function randomBytes(length, random) {
  return Buffer.from(Array.from({ length }, () => Math.floor(random() * 256)));
}

/**
 * A new case for the --minutes mode: the same mutations, but more of them, and random bytes
 * of a random length. The seed decides everything, so a case can be made again.
 */
function extraCase(random, index) {
  const source = SOURCES[Math.floor(random() * SOURCES.length)];
  const dir = join(keyPairs, source.dir);
  if (!existsSync(dir)) return undefined;
  const newBytes = new Uint8Array(readFileSync(join(dir, source.new)));
  const mutation = MUTATIONS[Math.floor(random() * MUTATIONS.length)];
  let bytes;
  switch (mutation) {
    case 'flip': bytes = flipBytes(newBytes, random, 64); break;
    case 'cut': bytes = cutFile(newBytes, random); break;
    case 'repeat': bytes = repeatPart(newBytes, random, 1000, 5000); break;
    case 'junk': bytes = insertJunk(newBytes, random, 32 + Math.floor(random() * 992)); break;
    case 'zip-entry': bytes = swapZipEntry(newBytes, random); break;
    case 'header-number': bytes = changeHeaderNumber(newBytes, random); break;
    default: bytes = randomBytes(64 + Math.floor(random() * 1_000_000), random); break;
  }
  // The case keeps the extension of the format, so the front desk sees the same kind of file.
  const ext = source.new.split('.').pop();
  const name = `${source.format.toLowerCase()}-${mutation}-x${index}.${ext}`;
  const path = join(casesDir, name);
  writeFileSync(path, bytes);
  return {
    name, format: source.format, mutation,
    oldPath: join(dir, source.old), oldName: source.old,
    newPath: path, newName: name,
  };
}

/**
 * The answer key's safety pairs of the Text & Code family (Stage 12 Part J) and of ODT, RTF and
 * DOC (Stage 13 Part I). They are run as they are, not mutated: each one must end in a clear
 * message of ours or in a correct result, inside the same time and memory limits as every other
 * case. The script pair is harmless: it holds one command, `touch`, and it is never run (the
 * plan's section 6); so are the three payloads of the new formats.
 */
const KEY_CASES = [
  { id: 'unsafe-41-binary-named-py', old: 'old.py', new: 'new.py' },
  { id: 'unsafe-43-deep-json', old: 'old.json', new: 'new.json' },
  { id: 'unsafe-44-deep-xml', old: 'old.xml', new: 'new.xml' },
  { id: 'unsafe-45-script-file', old: 'old.sh', new: 'new.sh' },
  { id: 'unsafe-46-odt-zip-bomb', old: 'old.odt', new: 'new.odt', format: 'ODT' },
  { id: 'unsafe-47-odt-too-many-entries', old: 'old.odt', new: 'new.odt', format: 'ODT' },
  { id: 'unsafe-48-odt-doctype', old: 'old.odt', new: 'new.odt', format: 'ODT' },
  { id: 'unsafe-49-odt-deep-xml', old: 'old.odt', new: 'new.odt', format: 'ODT' },
  { id: 'unsafe-50-odt-script-part', old: 'old.odt', new: 'new.odt', format: 'ODT' },
  { id: 'unsafe-51-odt-renamed', old: 'old.odt', new: 'new.odt', format: 'ODT' },
  { id: 'unsafe-52-rtf-deep-groups', old: 'old.rtf', new: 'new.rtf', format: 'RTF' },
  { id: 'unsafe-53-rtf-unbalanced', old: 'old.rtf', new: 'new.rtf', format: 'RTF' },
  { id: 'unsafe-54-rtf-object', old: 'old.rtf', new: 'new.rtf', format: 'RTF' },
  { id: 'unsafe-55-rtf-huge-bin', old: 'old.rtf', new: 'new.rtf', format: 'RTF' },
  { id: 'unsafe-56-rtf-named-doc', old: 'old.doc', new: 'new.doc', format: 'RTF' },
  { id: 'unsafe-57-doc-fat-cycle', old: 'old.doc', new: 'new.doc', format: 'DOC' },
  { id: 'unsafe-58-doc-many-streams', old: 'old.doc', new: 'new.doc', format: 'DOC' },
  { id: 'unsafe-59-doc-not-word', old: 'old.doc', new: 'new.doc', format: 'DOC' },
  { id: 'unsafe-60-doc-macro-storage', old: 'old.doc', new: 'new.doc', format: 'DOC' },
  { id: 'unsafe-61-doc-encrypted', old: 'old.doc', new: 'new.doc', format: 'DOC' },
];

/** The cases: every format, every mutation, three of each, and the answer key's own pairs. */
function buildCases() {
  const random = rng(seed);
  const cases = [];
  for (const source of SOURCES) {
    const dir = join(keyPairs, source.dir);
    if (!existsSync(dir)) { console.log(`(no source for ${source.format}: ${source.dir})`); continue; }
    const oldBytes = new Uint8Array(readFileSync(join(dir, source.old)));
    const newBytes = new Uint8Array(readFileSync(join(dir, source.new)));
    for (const mutation of MUTATIONS) {
      for (let n = 0; n < 3; n++) {
        let bytes;
        switch (mutation) {
          case 'flip': bytes = flipBytes(newBytes, random); break;
          case 'cut': bytes = cutFile(newBytes, random); break;
          case 'repeat': bytes = repeatPart(newBytes, random); break;
          case 'junk': bytes = insertJunk(newBytes, random); break;
          case 'zip-entry': bytes = swapZipEntry(newBytes, random); break;
          case 'header-number': bytes = changeHeaderNumber(newBytes, random); break;
          default: bytes = randomBytes(64 + Math.floor(random() * 4096), random); break;
        }
        // The case keeps the extension of the format, so the front desk sees the same kind of file.
        const ext = source.new.split('.').pop();
        const name = `${source.format.toLowerCase()}-${mutation}-${n}.${ext}`;
        const path = join(casesDir, name);
        writeFileSync(path, bytes);
        cases.push({
          name, format: source.format, mutation,
          oldPath: join(dir, source.old), oldName: source.old,
          newPath: path, newName: name,
        });
      }
    }
  }
  // The answer key's safety pairs of the Text & Code family and of ODT, RTF and DOC, as they are.
  for (const c of KEY_CASES) {
    const dir = join(keyPairs, c.id);
    if (!existsSync(dir)) { console.log(`(no answer key pair for ${c.id})`); continue; }
    cases.push({
      name: c.id, format: c.format ?? 'Code', mutation: `answer-key-${c.id}`,
      oldPath: join(dir, c.old), oldName: c.old,
      newPath: join(dir, c.new), newName: c.new,
    });
  }
  return cases;
}

/** When the --minutes run is over. */
const deadline = minutes > 0 ? Date.now() + minutes * 60_000 : Infinity;

const cases = buildCases().filter((c) => !only || c.format.toLowerCase() === only.toLowerCase());
console.log(`seed: ${seed}`);
console.log(`mode: ${mode}`);
console.log(`${cases.length} cases${minutes > 0 ? `, and new ones until ${minutes} minutes are up` : ''}`);

/**
 * The cases of the run: the fixed ones, and with --minutes the new ones, made from the same
 * seed, until the time is up.
 */
function* casesOfTheRun() {
  yield* cases;
  if (minutes <= 0) return;
  const random = rng((seed ^ 0x5f3759df) >>> 0);
  let index = 0;
  while (Date.now() < deadline) {
    const c = extraCase(random, index++);
    if (!c) continue;
    if (only && c.format.toLowerCase() !== only.toLowerCase()) continue;
    yield c;
  }
}

if (mode === 'node') {
  // Every case in its own process: a 120 s limit and a 1 GB heap.
  const runOne = (c) => new Promise((done) => {
    const started = Date.now();
    const child = spawn(process.execPath, ['--max-old-space-size=1024', join(ROOT, 'tools/stress/one.mjs'), c.oldPath, c.newPath], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { err += d; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, timeLimit * 1000);
    child.on('close', (code) => {
      clearTimeout(timer);
      const seconds = (Date.now() - started) / 1000;
      let outcome = 'FAIL';
      let detail = '';
      const line = out.trim().split('\n').at(-1);
      if (line) {
        try {
          const r = JSON.parse(line);
          outcome = r.outcome;
          detail = r.detail;
        } catch { detail = line.slice(0, 200); }
      } else {
        const oom = /out of memory|Allocation failed/i.test(err);
        detail = oom ? 'out of memory' : `the process died (code ${code}): ${err.split('\n').filter((l) => l.trim()).slice(0, 2).join(' ').slice(0, 200)}`;
      }
      if (seconds > timeLimit) { outcome = 'FAIL'; detail = `over ${timeLimit} s (${seconds.toFixed(1)} s)`; }
      done({ ...c, seconds, outcome, detail });
    });
  });

  let ok = 0, failed = 0, run = 0;
  const byFormat = {};
  for (const c of casesOfTheRun()) {
    run++;
    const r = await runOne(c);
    const f = byFormat[c.format] ?? (byFormat[c.format] = { ok: 0, fail: 0 });
    if (r.outcome === 'FAIL') {
      failed++;
      f.fail++;
      const keep = join(failsDir, `${c.name}.bin`);
      writeFileSync(keep, readFileSync(c.newPath));
      console.log(`FAIL ${c.name} | ${r.seconds.toFixed(1)} s | ${r.detail} | seed ${seed} | saved: ${keep}`);
    } else {
      ok++;
      f.ok++;
      console.log(`ok   ${c.name} | ${r.seconds.toFixed(1)} s | ${r.outcome} | ${r.detail}`);
    }
  }
  console.log(`\ncases run: ${run}, ok: ${ok}, FAIL: ${failed}`);
  for (const [format, f] of Object.entries(byFormat)) console.log(`  ${format}: ${f.ok} ok, ${f.fail} FAIL`);
  if (failed) process.exit(1);
} else {
  const dist = resolve('apps/web/dist');
  if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
  const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');
  const WEB = fileURLToPath(new URL('../../apps/web/', import.meta.url));
  const freePort = () => new Promise((r) => { const s = createNetServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
  const port = await freePort();
  const server = await preview({ root: WEB, configFile: join(WEB, 'vite.config.ts'), logLevel: 'silent', build: { outDir: dist }, preview: { host: '127.0.0.1', port, strictPort: true, open: false } });
  const origin = `http://127.0.0.1:${port}`;
  function rendererMiB() {
    let kb = 0;
    for (const pid of readdirSync('/proc')) {
      if (!/^\d+$/.test(pid)) continue;
      try {
        const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8');
        if (!cmd.includes('--type=renderer') || !cmd.includes('chrom')) continue;
        const m = /VmRSS:\s+(\d+) kB/.exec(readFileSync(`/proc/${pid}/status`, 'utf8'));
        if (m) kb += Number(m[1]);
      } catch { /* the process ended */ }
    }
    return Math.round(kb / 1024);
  }
  /**
   * The browser mode's cases: the sample of the fixed set (the first case of every format
   * and every mutation), and with --minutes every case, and then the new ones, until the
   * time is up.
   */
  function* browserCases() {
    if (minutes > 0) { yield* casesOfTheRun(); return; }
    const seen = new Set();
    for (const c of cases) {
      const key = `${c.format}-${c.mutation}`;
      if (seen.has(key)) continue;
      seen.add(key);
      yield c;
    }
  }
  /**
   * A PDF case is measured WARM. The PDF machinery (pdf.js and the page workers) costs about
   * 75 MiB the first time it runs in a page, whatever file it is given (the numbers of
   * review-shots/s10-c4.md, OPEN FOR THE OWNER 1): the first PDF comparison in a fresh page pays
   * for the machinery, and every later one does not. So the small valid PDF pair is compared
   * first, in the same page, and the base is taken after it: what the case costs is then the
   * file's own cost and not the machinery's first time. Nothing else in the suite changes, and
   * no line moves.
   */
  async function warmUpPdf(page) {
    const dir = join(keyPairs, 'pdf-01-text-edited');
    await page.locator('input[type=file]').nth(0).setInputFiles(join(dir, 'old.pdf'));
    await page.locator('input[type=file]').nth(1).setInputFiles(join(dir, 'new.pdf'));
    const compareButton = page.getByRole('button', { name: 'Compare Files' });
    await compareButton.waitFor({ state: 'visible', timeout: 120000 });
    // The button is off until the two files are read.
    const doorStart = Date.now();
    while (Date.now() - doorStart < 120000) {
      if (await compareButton.isEnabled().catch(() => false)) break;
      await page.waitForTimeout(250);
    }
    await compareButton.click({ timeout: 30_000 });
    await page.waitForSelector('main.results, [role=alert]', { timeout: 120000 });
    // Back to the upload screen, in the same page: the PDF machinery stays warm.
    await page.getByRole('button', { name: 'New Comparison' }).click({ timeout: 30_000 });
    await page.waitForSelector('input[type=file]', { timeout: 120000, state: 'attached' });
  }
  const browser = await chromium.launch();
  let ok = 0, failed = 0, run = 0;
  const byFormat = {};
  try {
    for (const c of browserCases()) {
      run++;
      const context = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
      const page = await context.newPage();
      const problems = [];
      page.on('dialog', async (d) => { problems.push(`a dialog appeared: ${d.message()}`); await d.dismiss().catch(() => {}); });
      page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
      page.on('console', (m) => { if (m.type() === 'error') problems.push(`console error: ${m.text().slice(0, 160)}`); });
      await page.goto(origin + '/');
      await page.waitForSelector('input[type=file]', { timeout: 120000 });
      if (c.format === 'PDF') await warmUpPdf(page);
      const base = rendererMiB();
      let peak = base;
      const timer = setInterval(() => { peak = Math.max(peak, rendererMiB()); }, 200);
      const started = Date.now();
      let outcome = 'FAIL';
      let detail = '';
      try {
        await page.locator('input[type=file]').nth(0).setInputFiles(c.oldPath);
        await page.locator('input[type=file]').nth(1).setInputFiles(c.newPath);
        // The front desk may refuse a file when it is chosen: the message is on the screen then, and
        // the Compare Files button stays off. So the wait is for one of the two.
        const compareButton = page.getByRole('button', { name: 'Compare Files' });
        const doorStart = Date.now();
        let door = '';
        while (Date.now() - doorStart < timeLimit * 1000) {
          if (await page.locator('[role=alert]').count()) { door = 'refused'; break; }
          if (await compareButton.isEnabled().catch(() => false)) { door = 'ready'; break; }
          await page.waitForTimeout(250);
        }
        if (door === 'ready') {
          await compareButton.click({ timeout: 30_000 });
          await page.waitForSelector('main.results, [role=alert]', { timeout: timeLimit * 1000 });
        }
        const alert = page.locator('[role=alert]');
        if (await alert.count()) { outcome = 'refused'; detail = (await alert.first().textContent()) ?? ''; }
        else { outcome = 'result'; detail = `${await page.locator('.changes__list [data-change]').count()} cards`; }
      } catch (error) {
        outcome = 'FAIL';
        detail = String(error).split('\n')[0].slice(0, 160);
      }
      const seconds = (Date.now() - started) / 1000;
      clearInterval(timer);
      peak = Math.max(peak, rendererMiB());
      // The rules of the browser safety check: a refusal under base + 60 MiB, a comparison under 1 GB.
      const limit = outcome === 'refused' ? base + 60 : 1024;
      if (peak > limit) problems.push(`memory: peak ${peak} MiB is over the ${limit} MiB line (base ${base} MiB)`);
      // The page must still work after the hostile file.
      try {
        await page.goto(origin + '/');
        await page.waitForSelector('input[type=file]', { timeout: 120000, state: 'attached' });
        await page.locator('input[type=file]').nth(0).setInputFiles(join(keyPairs, 'text-01-words-edited', 'old.txt'));
        await page.locator('input[type=file]').nth(1).setInputFiles(join(keyPairs, 'text-01-words-edited', 'new.txt'));
        const afterButton = page.getByRole('button', { name: 'Compare Files' });
        const afterStart = Date.now();
        while (Date.now() - afterStart < 120000) {
          if (await page.locator('[role=alert]').count()) break;
          if (await afterButton.isEnabled().catch(() => false)) break;
          await page.waitForTimeout(250);
        }
        if (await afterButton.isEnabled().catch(() => false)) {
          await afterButton.click({ timeout: 30000 });
          await page.waitForSelector('main.results, [role=alert]', { timeout: 120000 });
        }
        if (await page.locator('main.results').count()) {
          if (!(await page.locator('.changes__list [data-change]').count())) problems.push('the page did not work afterwards: no changes');
        } else problems.push(`the page did not work afterwards: ${(await page.locator('[role=alert]').first().textContent().catch(() => '')) ?? 'no result'}`);
      } catch (error) {
        problems.push(`the page did not work afterwards: ${String(error).split('\n')[0].slice(0, 120)}`);
      }
      const f = byFormat[c.format] ?? (byFormat[c.format] = { ok: 0, fail: 0 });
      if (outcome === 'FAIL' || problems.length) {
        failed++;
        f.fail++;
        console.log(`FAIL ${c.name} | ${seconds.toFixed(1)} s | peak ${peak} MiB (base ${base}) | ${detail}${problems.length ? ` | ${problems.join(' ; ')}` : ''}`);
      } else {
        ok++;
        f.ok++;
        console.log(`ok   ${c.name} | ${seconds.toFixed(1)} s | peak ${peak} MiB (base ${base}) | ${outcome} | ${detail}`);
      }
      await context.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }
  console.log(`\ncases run: ${run}, ok: ${ok}, FAIL: ${failed}`);
  for (const [format, f] of Object.entries(byFormat)) console.log(`  ${format}: ${f.ok} ok, ${f.fail} FAIL`);
  if (failed) process.exit(1);
}
