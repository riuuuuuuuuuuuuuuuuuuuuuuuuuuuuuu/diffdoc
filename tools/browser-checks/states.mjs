// Every state the SPEC's section 8 names, produced on the built site and written down.
//
// Usage: node tools/browser-checks/states.mjs [--out <dir>] [--only <id>] [--list]
//   --out <dir>   where the screenshots go (default review-shots/s11-g2/states)
//   --only <id>   one state (or the ones whose id starts with it), for a slow state on its own
//   --list        the states and nothing else
//
// Playwright is not a dependency of the repo: set PLAYWRIGHT to its index.mjs,
// or have "playwright" resolvable from here. See README.md.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync, cpSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { buildPdf } from '../../packages/engine/src/readers/pdf/fixture.ts';
// Stage 13 Part F: the three new formats' own fixtures, so a state can be produced without a
// file in the answer key.
import { buildOdt } from '../../packages/engine/src/readers/odt/fixture.ts';
import { buildRtf } from '../../packages/engine/src/readers/rtf/fixture.ts';
import { buildDoc } from '../../packages/engine/src/readers/doc/docFixture.ts';
import { buildZip } from '../../packages/engine/src/readers/docx/fixture.ts';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const flag = (name) => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const dist = resolve(option('--dist', join(ROOT, 'apps/web/dist')));
const out = resolve(option('--out', join(ROOT, 'review-shots/s11-g2/states')));
const only = option('--only', undefined);
if (flag('--list')) { console.log(CASES.map((c) => `${c.id}\t${c.what}`).join('\n')); process.exit(0); }
if (!existsSync(join(dist, 'index.html'))) { console.error(`No built site in ${dist}. Run npm run build first.`); process.exit(2); }
const { chromium } = await import(process.env.PLAYWRIGHT ? pathToFileURL(resolve(process.env.PLAYWRIGHT)).href : 'playwright');

const KEY = join(ROOT, 'answer-key/pairs');
const pair = (name, side) => join(KEY, name, `${side}.${side === 'old' ? 'txt' : 'txt'}`);

/** A file of the answer key, by its pair and its side and its extension. */
const f = (dir, name) => join(KEY, dir, name);

/** The texts the site shows as a message, a notice or a verdict. */
const MESSAGE_SELECTORS = [
  'p.message', '.nothing h2', '.changes__nothing', '.search__none', '.info-notes li',
  '.sensitivity__hidden', '.filters__showing', '.page-wait', '.progress', '.privacy__internet',
];

const CASES = [
  {
    id: '01-file-too-large',
    what: 'A file over 50 MB',
    old: null,
    new: f('unsafe-05-over-every-limit', 'new.pdf'),
    expect: /This file is .* MB\. DiffDoc compares files up to 50 MB\./,
  },
  {
    id: '01b-text-file-over-2-mb',
    what: 'A plain text file over 2 MB',
    old: null,
    new: f('unsafe-14-txt-over-limit', 'new.txt'),
    expect: /This file is .* MB\. DiffDoc compares files up to 2 MB\./,
  },
  {
    id: '02-markdown-over-limit',
    what: 'A Markdown file over its 1 MB limit',
    old: null,
    new: f('md-05-just-over-limit', 'new.md'),
    expect: /This file is .* MB\. DiffDoc compares files up to 1 MB\./,
  },
  {
    id: '03-pdf-too-many-pages',
    what: 'A PDF with more than 300 pages',
    old: f('unsafe-25-pdf-too-many-pages', 'old.pdf'),
    new: f('unsafe-25-pdf-too-many-pages', 'new.pdf'),
    expect: /This PDF has \d+ pages\. DiffDoc compares up to 300 pages\./,
  },
  {
    id: '04-word-too-many-pages',
    what: 'A Word file with more than 300 pages',
    old: f('unsafe-07-docx-pages', 'old.docx'),
    new: f('unsafe-07-docx-pages', 'new.docx'),
    expect: /This Word file has \d+ pages\. DiffDoc compares up to 300 pages\./,
  },
  // Stage 13 Part F: the three new page-limit messages (13.20), each from the file's own count.
  {
    id: '04b-odt-too-many-pages',
    what: 'An ODT file with more than 300 pages',
    old: 'TEMP:pages.odt',
    new: 'TEMP:pages.odt',
    expect: /This ODT file has \d+ pages\. DiffDoc compares up to 300 pages\./,
  },
  {
    id: '04c-rtf-too-many-pages',
    what: 'An RTF file with more than 300 pages',
    old: 'TEMP:pages.rtf',
    new: 'TEMP:pages.rtf',
    expect: /This RTF file has \d+ pages\. DiffDoc compares up to 300 pages\./,
  },
  {
    id: '04d-doc-too-many-pages',
    what: 'A DOC file with more than 300 pages',
    old: 'TEMP:pages.doc',
    new: 'TEMP:pages.doc',
    expect: /This DOC file has \d+ pages\. DiffDoc compares up to 300 pages\./,
  },
  {
    id: '05-cannot-pair',
    what: 'Two files that cannot be compared with each other',
    old: f('text-01-words-edited', 'old.txt'),
    new: f('img-01-one-area-edited', 'old.png'),
    expect: /These two files can't be compared with each other\./,
  },
  {
    id: '06-unsupported-format',
    what: 'A format outside the eight',
    old: null,
    new: 'TEMP:deck.pptx',
    expect: /DiffDoc doesn't support \.pptx files\./,
  },
  {
    id: '07-password-word',
    what: 'A password-protected Word file',
    old: null,
    new: f('unsafe-06-docx-password', 'new.docx'),
    expect: /This Word file is password-protected, so DiffDoc can't open it\./,
  },
  {
    id: '07b-password-pdf',
    what: 'A password-protected PDF',
    old: f('pdf-01-text-edited', 'old.pdf'),
    new: 'TEMP:locked.pdf',
    expect: /This PDF is password-protected, so DiffDoc can't open it\./,
  },
  // Stage 13 Part F: the ODT and DOC password messages (13.20), and the hybrid zip (13.25).
  {
    id: '07c-password-odt',
    what: 'A password-protected ODT file',
    old: 'TEMP:locked.odt',
    new: 'TEMP:locked.odt',
    expect: /This ODT file is password-protected, so DiffDoc can't open it\./,
  },
  {
    id: '07d-password-doc',
    what: 'A password-protected DOC file',
    old: 'TEMP:locked.doc',
    new: 'TEMP:locked.doc',
    expect: /This DOC file is password-protected, so DiffDoc can't open it\./,
  },
  {
    id: '09b-hybrid-unsafe-odt',
    what: 'A zip that is both a Word file and an ODT package, named .odt',
    old: null,
    new: 'TEMP:hybrid.odt',
    expect: /This file couldn't be opened safely, so DiffDoc stopped\./,
  },
  {
    id: '09c-hybrid-unsafe-docx',
    what: 'The same zip, named .docx',
    old: null,
    new: 'TEMP:hybrid.docx',
    expect: /This file couldn't be opened safely, so DiffDoc stopped\./,
  },
  {
    id: '08-damaged',
    what: 'A damaged file',
    old: f('unsafe-01-damaged-pdf', 'old.pdf'),
    new: f('unsafe-01-damaged-pdf', 'new.pdf'),
    expect: /This file is damaged and couldn't be opened\./,
  },
  {
    id: '09-unsafe',
    what: 'A file that cannot be opened safely',
    old: f('unsafe-03-docx-zip-bomb', 'old.docx'),
    new: f('unsafe-03-docx-zip-bomb', 'new.docx'),
    expect: /This file couldn't be opened safely, so DiffDoc stopped\./,
  },
  {
    id: '10-picture-over-120-megapixels',
    what: 'A picture over the 120 megapixel ceiling',
    old: f('unsafe-08-pixel-bomb', 'old.png'),
    new: f('unsafe-08-pixel-bomb', 'new.png'),
    expect: /This picture is .* megapixels\. DiffDoc opens pictures up to 120 megapixels\./,
  },
  {
    id: '11-too-many-scanned-pages',
    what: 'A PDF with more than 50 scanned pages',
    old: f('pdf-28-too-many-scanned-pages', 'old.pdf'),
    new: f('pdf-28-too-many-scanned-pages', 'new.pdf'),
    expect: /This PDF has \d+ scanned pages\. DiffDoc reads up to 50 scanned pages\./,
  },
  {
    id: '12-file-changed-on-disk',
    what: 'A file that cannot be read any more (taken away on the disk after it was chosen)',
    old: null,
    new: 'TEMP:changed.txt',
    removeOnDisk: true,
    expect: /DiffDoc couldn't read a file\. It may have been changed or moved\. Please choose it again\./,
  },
  {
    id: '13-identical',
    what: 'The two files are the same file',
    old: f('text-01-words-edited', 'old.txt'),
    new: f('text-01-words-edited', 'old.txt'),
    expect: /These two files are identical\./,
  },
  {
    id: '14-no-differences',
    what: 'Two files that differ, but with no change to report',
    old: f('img-04-resaved-jpg', 'old.jpg'),
    new: f('img-04-resaved-jpg', 'new.jpg'),
    expect: /No differences found\./,
  },
  {
    id: '15-scan-notice',
    what: 'A scanned file',
    old: f('pdf-09-scanned-text-edited', 'old.pdf'),
    new: f('pdf-09-scanned-text-edited', 'new.pdf'),
    expect: /This file is a scan\./,
    slow: true,
  },
  {
    id: '16-image-over-50-megapixels',
    what: 'A picture over 50 megapixels, compared at reduced size',
    old: f('img-22-over-50mp', 'old.png'),
    new: f('img-22-over-50mp', 'new.png'),
    expect: /This image is larger than 50 megapixels, so it was compared at reduced size\./,
    slow: true,
  },
  {
    id: '17-animated-image',
    what: 'An animated image',
    old: f('img-17-animated-webp', 'old.webp'),
    new: f('img-17-animated-webp', 'new.webp'),
    expect: /Only the first frame of an animated image is compared\./,
  },
  {
    id: '18-word-notes-not-compared',
    what: 'A Word file with a comment in it',
    old: join(ROOT, 'tools/browser-checks/pairs/mockup-notes/notes_old.docx'),
    new: join(ROOT, 'tools/browser-checks/pairs/mockup-notes/notes_new.docx'),
    // The owner's answer of 2026-12-12, 13.22: one sentence for every document format. (This
    // check still expected the sentence that said "inside Word files" until round 2; the full
    // states run had not been run since Stage 13 Part F.)
    expect: /Notes, comments and text boxes inside document files aren't compared\./,
  },
  {
    id: '19-nothing-matches',
    what: 'A search that matches nothing',
    old: f('text-01-words-edited', 'old.txt'),
    new: f('text-01-words-edited', 'new.txt'),
    expect: /Nothing matches/,
    run: async (page) => {
      await page.locator('input[type=search]').fill('zzzznotthere');
      await page.waitForSelector('.search__none', { timeout: 20000 });
    },
  },
  {
    id: '20-no-changes-match-filters',
    what: 'Filters that hide every change',
    old: f('text-01-words-edited', 'old.txt'),
    new: f('text-01-words-edited', 'new.txt'),
    expect: /No changes match the filters/,
    run: async (page) => {
      for (const name of ['Added', 'Removed', 'Modified']) {
        await page.getByRole('button', { name: new RegExp(`^${name}$`) }).click();
        await page.waitForTimeout(150);
      }
      await page.waitForSelector('.changes__nothing', { timeout: 20000 });
    },
  },
  {
    id: '21-no-changes-with-switches',
    what: 'Ignore switches that hide every change',
    old: f('text-05-capitals-only', 'old.txt'),
    new: f('text-05-capitals-only', 'new.txt'),
    expect: /No changes shown with these switches on\./,
    run: async (page) => {
      // The switch shows the state of the result on screen and changes it only when the new result
      // comes (SPEC decision 172), so Playwright's check() (which wants the box to change at once)
      // fails. The box is clicked, and the check waits for the box to be checked AND for the
      // message to be on the screen (the check's own 30 s wait, decision 197). If the wait runs
      // out the state is a PROBLEM: it is never skipped.
      await page.getByRole('checkbox', { name: /Ignore capitals/ }).click();
      const ready = await page.waitForFunction(() => {
        const box = [...document.querySelectorAll('label.ignore__switch input[type=checkbox]')]
          .find((i) => /Ignore capitals/i.test(i.closest('label')?.textContent ?? ''));
        return !!box && box.checked && !!document.querySelector('.changes__nothing');
      }, undefined, { timeout: 30000 }).then(() => true, () => false);
      if (!ready) throw new Error('the "Ignore capitals" switch did not turn on and the message did not come within 30 s');
      await page.waitForTimeout(500);
    },
  },
  {
    id: '22-progress-line',
    what: 'The progress line and its Cancel, while the files are compared',
    old: f('img-22-over-50mp', 'old.png'),
    new: f('img-22-over-50mp', 'new.png'),
    expect: /Comparing your files|Cancel/,
    during: true,
    slow: true,
  },
  {
    id: '23-cancelled',
    what: 'A comparison the user cancels',
    old: f('img-22-over-50mp', 'old.png'),
    new: f('img-22-over-50mp', 'new.png'),
    expect: /Comparison cancelled\. Nothing was uploaded\./,
    run: async (page) => {
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.getByRole('button', { name: 'Cancel' }).waitFor({ timeout: 30000 });
      await page.waitForTimeout(500);
      await page.getByRole('button', { name: 'Cancel' }).click();
      await page.waitForSelector('p.message[role=alert]', { timeout: 30000 });
    },
    selfCompare: true,
    slow: true,
  },
  {
    id: '24-page-drawn-smaller',
    what: 'A PDF page drawn smaller than its full size (the 4,000 px cap)',
    old: f('pdf-a0-small-change', 'old.pdf'),
    new: f('pdf-a0-small-change', 'new.pdf'),
    expect: /This page was drawn smaller, so very small changes may not show\./,
    run: async (page) => {
      const pages = page.getByRole('tab', { name: 'Pages' });
      if (await pages.count()) {
        await pages.click();
        await page.waitForSelector('p.page-wait:has-text("drawn smaller")', { timeout: 240000 }).catch(() => {});
        await page.waitForTimeout(1500);
      }
    },
    slow: true,
  },
  {
    id: '25-part-not-loaded',
    what: 'A tool of the site that cannot be loaded (the network is off)',
    old: f('text-01-words-edited', 'old.txt'),
    new: f('text-01-words-edited', 'new.txt'),
    expect: /DiffDoc couldn't load a part it needs\./,
    offline: true,
  },
  {
    id: '26-markdown-too-complex',
    what: 'A Markdown file whose reading takes too long (the 60 s stop)',
    // md-07 is read in under 60 s on a fast machine (the nightly of 2026-11-26 read it in time and the site showed a normal result), so md-06 is used here: it reached the 60 s stop on GitHub (60301 ms).
    old: f('md-06-too-complex-links', 'old.md'),
    new: f('md-06-too-complex-links', 'new.md'),
    expect: /This Markdown file is too complex for DiffDoc to read, so DiffDoc stopped\./,
    compare: true,
    slow: true,
    wait: 180000,
  },
  {
    id: '28-privacy-internet-line',
    what: 'The Privacy section: the one line about the internet',
    old: null,
    new: null,
    expect: /DiffDoc needs the internet to load its tools, and your files are still never sent anywhere\./,
    home: true,
  },
  {
    id: '27-file-changed-on-disk-second-press',
    what: 'The second press of Compare Files, with a file that cannot be read any more',
    old: f('pdf-01-text-edited', 'old.pdf'),
    new: 'TEMP:second.pdf',
    expect: /DiffDoc couldn't read a file\. It may have been changed or moved\. Please choose it again\./,
    secondPress: true,
  },
];

const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = createServer((req, res) => {
  const p = join(dist, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  if (!existsSync(p)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[extname(p)] ?? 'application/octet-stream' }); res.end(readFileSync(p));
}).listen(0);
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
mkdirSync(out, { recursive: true });

/** The messages the site shows now, in the order they are on the screen. */
const messagesOf = async (page) => {
  const texts = [];
  for (const sel of MESSAGE_SELECTORS) {
    const found = await page.locator(sel).allTextContents().catch(() => []);
    for (const t of found) { const s = t.replace(/\s+/g, ' ').trim(); if (s && !texts.includes(s)) texts.push(s); }
  }
  return texts;
};

const results = [];
for (const c of CASES) {
  if (only && !c.id.startsWith(only)) continue;
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, colorScheme: 'light' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
  const temp = [];
  const notes = [];
  try {
    await page.goto(origin + '/');
    const inputs = page.locator('input[type=file]');
    const resolveFile = async (path) => {
      if (!path) return undefined;
      if (path.startsWith('TEMP:')) {
        const name = path.slice(5);
        const tmp = join(tmpdir(), `diffdoc-states-${name}`);
        if (name === 'deck.pptx') writeFileSync(tmp, Buffer.from('not a presentation'));
        else if (name === 'locked.pdf') {
          // A PDF with a standard security handler whose check values match no password, so the
          // empty password pdf.js tries first fails (the same file the engine's own test builds).
          const hex = (n, seed) => Array.from({ length: n }, (_, k) => ((k * 37 + seed) & 0xff).toString(16).padStart(2, '0')).join('');
          const bytes = buildPdf({
            pages: [{ texts: [{ text: 'Locked', x: 20, y: 40 }] }],
            objects: [`<< /Filter /Standard /V 2 /R 3 /Length 128 /P -3904 /O <${hex(32, 11)}> /U <${hex(32, 29)}> >>`],
            trailerExtra: `/Encrypt 7 0 R /ID [<${hex(16, 3)}> <${hex(16, 3)}>]`,
          });
          writeFileSync(tmp, Buffer.from(bytes));
        }
        // Stage 13 Part F: the three page-limit files, the two password files and the hybrid zip.
        else if (name === 'pages.odt') writeFileSync(tmp, Buffer.from(buildOdt({ meta: '<meta:document-statistic meta:page-count="301"/>' })));
        else if (name === 'pages.rtf') writeFileSync(tmp, Buffer.from(buildRtf({ body: '{\\info{\\nofpages301}}\\pard\\plain Hello\\par' })));
        else if (name === 'pages.doc') writeFileSync(tmp, Buffer.from(buildDoc({ body: [{ text: 'One page' }], dopPages: 301 })));
        else if (name === 'locked.odt') {
          const manifest = '<?xml version="1.0"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">'
            + '<manifest:file-entry manifest:full-path="content.xml"><manifest:encryption-data manifest:checksum-type="SHA1" manifest:checksum="0c9b2e5f"/></manifest:file-entry>'
            + '</manifest:manifest>';
          writeFileSync(tmp, Buffer.from(buildOdt({ manifestXml: manifest })));
        }
        else if (name === 'locked.doc') writeFileSync(tmp, Buffer.from(buildDoc({ body: [{ text: 'Secret words' }], encrypted: true })));
        else if (name === 'hybrid.odt' || name === 'hybrid.docx') {
          const bytes = buildZip([
            { name: 'mimetype', data: 'application/vnd.oasis.opendocument.text', method: 0 },
            { name: 'word/document.xml', data: '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body/></w:document>', method: 0 },
          ]);
          writeFileSync(tmp, Buffer.from(bytes));
        }
        else if (name === 'changed.txt') cpSync(f('text-01-words-edited', 'old.txt'), tmp);
        else if (name === 'second.pdf') cpSync(f('pdf-01-text-edited', 'new.pdf'), tmp);
        temp.push(tmp);
        return tmp;
      }
      return path;
    };
    const oldPath = await resolveFile(c.old);
    const newPath = await resolveFile(c.new);
    if (c.offline) await context.setOffline(true);
    if (oldPath) await inputs.nth(0).setInputFiles(oldPath);
    if (newPath) await inputs.nth(1).setInputFiles(newPath);
    if (c.removeOnDisk) {
      // The file is taken away on the disk right after the browser was given it. Chromium reads
      // the file when it is read, so the read fails and the site says so.
      for (const t of temp) rmSync(t, { force: true });
      temp.length = 0;
    }
    if (c.secondPress) {
      // A PDF pair is compared once: the page lets go of the bytes and reads the file again on
      // the second press, so the file can be broken on the disk in between.
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('main.results', { timeout: 120000 });
      await page.getByRole('button', { name: 'Back to your files' }).click();
      await page.waitForSelector('input[type=file]', { timeout: 30000 });
      for (const t of temp) writeFileSync(t, Buffer.concat([readFileSync(t), Buffer.from('\nchanged\n')]));
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('p.message[role=alert]', { timeout: 60000 });
    } else if (c.compare) {
      // The message comes after the comparison, not when the file is chosen.
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('p.message[role=alert], main.results', { timeout: c.wait ?? 240000 });
    } else if (c.during) {
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('.progress', { timeout: 60000 });
      await page.waitForTimeout(1500);
    } else if (c.run) {
      if (!c.selfCompare) {
        await page.getByRole('button', { name: 'Compare Files' }).click();
        await page.waitForSelector('main.results', { timeout: 240000 });
      }
      await c.run(page);
    } else if (oldPath && newPath) {
      await page.getByRole('button', { name: 'Compare Files' }).click();
      await page.waitForSelector('main.results, p.message[role=alert]', { timeout: 240000 });
      await page.waitForTimeout(600);
    } else if (c.home) {
      // The home screen, scrolled to the section the state is in.
      await page.waitForTimeout(400);
      await page.locator(c.scrollTo ?? '#privacy').scrollIntoViewIfNeeded();
      await page.waitForTimeout(300);
    } else {
      // One file only: the front desk refuses it while it is chosen.
      await page.waitForSelector('p.message[role=alert]', { timeout: 60000 }).catch(() => {});
      await page.waitForTimeout(400);
    }
    const texts = await messagesOf(page);
    const summary = (await page.locator('.summary').allTextContents().catch(() => [])).join(' ').replace(/\s+/g, ' ').trim();
    const ok = texts.some((t) => c.expect.test(t)) || (c.during && texts.length >= 0 && await page.locator('.progress').count() > 0);
    const shot = join(out, `${c.id}.png`);
    // The verdict comes from the messages on the screen; the screenshot is only a picture of it, so a
    // failed screenshot is a note and not a PROBLEM.
    await page.screenshot({ path: shot, fullPage: true }).catch((error) => notes.push(`the screenshot failed: ${String(error?.message ?? error).slice(0, 200)}`));
    notes.push(`summary: ${summary || 'none'}`);
    if (errors.length) notes.push(`page errors: ${errors.join(' | ')}`);
    results.push({ id: c.id, what: c.what, ok, texts, notes, shot: shot.replace(`${ROOT}/`, '') });
    console.log(`${ok ? 'OK  ' : 'PROBLEM'} ${c.id}: ${texts.join(' | ') || '(nothing on screen)'}`);
  } catch (error) {
    const shot = join(out, `${c.id}.png`);
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    results.push({ id: c.id, what: c.what, ok: false, texts: [], notes: [`the run failed: ${String(error).slice(0, 300)}`], shot: shot.replace(`${ROOT}/`, '') });
    console.log(`PROBLEM ${c.id}: the run failed: ${String(error).slice(0, 200)}`);
  } finally {
    await context.close();
    for (const t of temp) rmSync(t, { force: true });
  }
}

await browser.close();
server.close();
writeFileSync(join(out, '..', 'states.json'), JSON.stringify(results, null, 1));
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length} states, ${results.length - bad.length} OK, ${bad.length} to look at: ${bad.map((r) => r.id).join(', ') || 'none'}`);
process.exitCode = bad.length ? 1 : 0;
