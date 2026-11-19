// The picture engine's stages, the old code and the new code in one process (Stage 10 Part D2).
//
// The old code is read from a git worktree of master:
//   git worktree add /tmp/dd-master master
//   ln -s "/home/kawai/comparison web/node_modules" /tmp/dd-master/node_modules
//
// The same pairs, three runs each, the two engines in turn, so the machine's noise hits both the
// same. It prints one line per pair with the stages of both engines.
//
//   node scripts/measure-picture-ab.mjs img-22-over-50mp speed-12-mp-picture
//   node scripts/measure-picture-ab.mjs --positions 0,84,100 img-real-01
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const worktree = option('--worktree', '/tmp/dd-master');
const rounds = Number(option('--rounds', '3'));
const positions = option('--positions', '0,50,84,100').split(',').map(Number);
const pairs = args.filter((a) => !a.startsWith('--'));

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const load = (path) => import(pathToFileURL(path).href);
const OLD = join(worktree, 'packages/engine/src');
if (!existsSync(join(OLD, 'compare/image.ts'))) {
  console.error(`The old engine is not in ${OLD}. Make the worktree first.`);
  process.exit(2);
}

/** One engine: its readers and its picture comparison. */
async function engine(root) {
  const useDecoder = (await load(`${root}/readers/raster/browser.ts`)).useDecoder;
  const sharpDecoder = (await load(`${root}/readers/raster/sharp-decoder.node.ts`)).sharpDecoder;
  useDecoder(sharpDecoder);
  return {
    png: (await load(`${root}/readers/png/read.ts`)).readPng,
    jpg: (await load(`${root}/readers/jpg/read.ts`)).readJpg,
    webp: (await load(`${root}/readers/webp/read.ts`)).readWebp,
    align: (await load(`${root}/compare/pictures/align.ts`)).align,
    compare: await load(`${root}/compare/pictures/compare.ts`),
    measure: await load(`${root}/compare/pictures/measure.ts`),
    settings: await load(`${root}/compare/pictures/settings.ts`),
    image: await load(`${root}/compare/image.ts`),
  };
}

const engines = { old: await engine(OLD), new: await engine(join(ROOT, 'packages/engine/src')) };

const ROOTS = [join(ROOT, 'answer-key/pairs'), join(ROOT, 'tools/browser-checks/pairs')];
const readerOf = (e, file) => {
  const ext = file.slice(file.lastIndexOf('.') + 1).toLowerCase();
  return ext === 'png' ? e.png : ext === 'jpg' || ext === 'jpeg' ? e.jpg : e.webp;
};

/** The stages of one engine on one pair: the reading, the comparison and the regroups. */
async function run(e, dir, files) {
  const t0 = performance.now();
  const oldRead = await readerOf(e, files.old)(new Uint8Array(readFileSync(join(dir, files.old))));
  const t1 = performance.now();
  const newRead = await readerOf(e, files.new)(new Uint8Array(readFileSync(join(dir, files.new))));
  const t2 = performance.now();
  const model = (side, read) => ({
    kind: 'image', format: files.old.slice(files.old.lastIndexOf('.') + 1).toLowerCase(),
    details: { name: side, sizeBytes: 0, format: 'png', dimensions: read.size }, pixels: read.pixels,
  });
  const oldPicture = model('old', oldRead), newPicture = model('new', newRead);
  const jpeg = files.old.endsWith('.jpg') || files.new.endsWith('.jpg');
  // The stages of the comparison, one by one (the calls the engine makes).
  const cut = e.measure.cutoffByte(e.settings.SENSITIVITY);
  const t3 = performance.now();
  const alignment = e.align(oldPicture.pixels, newPicture.pixels, { cut });
  const t4 = performance.now();
  const frame = e.compare.comparisonFrame(oldPicture.pixels, newPicture.pixels, alignment);
  const t5 = performance.now();
  const map = e.measure.differenceMap(frame.matched?.old ?? oldPicture.pixels, frame.matched?.new ?? newPicture.pixels, frame, () => {}, jpeg);
  const t6 = performance.now();
  const grouped = e.compare.regroupPictures(oldPicture.pixels, newPicture.pixels, {
    findings: [], differenceMap: map, frame, ...(alignment ? { alignment } : {}),
  }, { oldSize: oldRead.size, newSize: newRead.size });
  const t7 = performance.now();
  const { cards, comparison } = e.image.compareImagePixels(oldPicture, newPicture);
  const t8 = performance.now();
  const regroups = positions.map((position) => {
    const cutoff = e.settings.SENSITIVITY_MAX - ((e.settings.SENSITIVITY_MAX - e.settings.SENSITIVITY_MIN) * position) / 100;
    const t = performance.now();
    const next = e.image.regroupImagePixels(oldPicture, newPicture, comparison, cutoff);
    return { position, cutoff, ms: performance.now() - t, areas: next.comparison.findings.length };
  });
  const t9 = performance.now();
  return {
    readOld: t1 - t0, readNew: t2 - t1, read: t2 - t0,
    align: t4 - t3, frame: t5 - t4, map: t6 - t5, group: t7 - t6, compare: t8 - t7, regroup: t9 - t8,
    cards: cards.length, areas: grouped.findings.length, regroups,
  };
}

const pairFiles = (dir) => {
  const names = readdirSync(dir);
  const side = (which) => names.find((n) => n.startsWith(`${which}.`));
  return { old: side('old'), new: side('new') };
};

for (const pair of pairs) {
  const dir = ROOTS.map((r) => join(r, pair)).find((d) => existsSync(d));
  if (!dir) { console.log(`${pair}: not found`); continue; }
  const files = pairFiles(dir);
  const rows = { old: [], new: [] };
  for (let k = 0; k < rounds + 1; k++) {
    // The order changes every round, so neither engine always runs first.
    const names = k % 2 === 0 ? ['old', 'new'] : ['new', 'old'];
    for (const name of names) {
      const r = await run(engines[name], dir, files);
      if (k > 0) rows[name].push(r); // the first run warms the caches
    }
  }
  const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
  const line = [`${pair}:`];
  for (const name of ['old', 'new']) {
    const r = rows[name];
    const med = (key) => median(r.map((x) => x[key]));
    const parts = r.map((x) => `${x.regroups.map((g) => `${g.ms.toFixed(0)}`).join('/')}`).join(' ');
    line.push(`${name} read ${med('read').toFixed(0)} ms | align ${med('align').toFixed(0)} | frame ${med('frame').toFixed(0)} | map ${med('map').toFixed(0)} | group ${med('group').toFixed(0)} | compare ${med('compare').toFixed(0)} | regroups ${med('regroup').toFixed(0)} [${parts}] (${r[0].cards} cards)`);
  }
  console.log(line.join('\n  '));
}
