// Proves that a speed change in the picture engine changes no result (Stage 10 Part D2).
//
// It compares the engine of this checkout with the engine of another checkout (the old code, from a
// git worktree of master) on EVERY picture pair of the answer key and at EVERY slider position the
// checks use, and says that the change cards and the areas are exactly the same.
//
// The old code is read from a worktree:
//   git worktree add /tmp/dd-master master
//   ln -s "/home/kawai/comparison web/node_modules" /tmp/dd-master/node_modules
//
// This is a hand-run check: it makes thousands of comparisons and takes a while, so it is not part
// of `npm run check` (the hook). Run it by hand:
//
//   node scripts/check-picture-identical.mjs
//   node scripts/check-picture-identical.mjs --worktree /tmp/dd-master --positions 0,50,100
//
// It prints one line per pair and a summary: the pairs, the positions and the differences. It exits
// 1 when a pair differs (the change is then not a speed change).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const worktree = option('--worktree', '/tmp/dd-master');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OLD = join(worktree, 'packages/engine/src');

if (!existsSync(join(OLD, 'compare/image.ts'))) {
  console.error(`The old engine is not in ${OLD}. Make the worktree first:`);
  console.error(`  git worktree add ${worktree} master`);
  console.error(`  ln -s "${join(ROOT, 'node_modules')}" ${join(worktree, 'node_modules')}`);
  process.exit(2);
}

// The two engines, side by side.
const now = {
  compare: await import('../packages/engine/src/compare/image.ts'),
  settings: await import('../packages/engine/src/compare/pictures/settings.ts'),
};
const before = {
  compare: await import(`${OLD}/compare/image.ts`),
  settings: await import(`${OLD}/compare/pictures/settings.ts`),
};
const { useDecoder } = await import('../packages/engine/src/readers/raster/browser.ts');
const { sharpDecoder } = await import('../packages/engine/src/readers/raster/sharp-decoder.node.ts');
useDecoder(sharpDecoder);

const READERS = {
  png: (await import('../packages/engine/src/readers/png/read.ts')).readPng,
  jpg: (await import('../packages/engine/src/readers/jpg/read.ts')).readJpg,
  webp: (await import('../packages/engine/src/readers/webp/read.ts')).readWebp,
};

/** The slider's positions: the whole range, every fifth step. */
const positions = option('--positions', '')
  ? option('--positions', '').split(',').map(Number)
  : Array.from({ length: 21 }, (_, k) => k * 5);

/** The cut-off a slider position stands for (the site's own rule). */
const cutoffAt = (position) => now.settings.SENSITIVITY_MAX - ((now.settings.SENSITIVITY_MAX - now.settings.SENSITIVITY_MIN) * position) / 100;

const PAIRS = join(ROOT, 'answer-key/pairs');
const TOOL_PAIRS = join(ROOT, 'tools/browser-checks/pairs');

/** The picture pairs: the answer key's, and the tool's when they are built. */
function picturePairs() {
  const out = [];
  for (const dir of readdirSync(PAIRS).sort()) {
    const folder = join(PAIRS, dir);
    const names = readdirSync(folder);
    const old = names.find((n) => n.startsWith('old.'));
    const neu = names.find((n) => n.startsWith('new.'));
    if (!old || !neu) continue;
    const ext = old.slice(old.lastIndexOf('.') + 1).toLowerCase();
    if (!READERS[ext]) continue;
    out.push({ id: dir, folder, old: join(folder, old), new: join(folder, neu), ext });
  }
  for (const dir of readdirSync(TOOL_PAIRS).sort()) {
    const folder = join(TOOL_PAIRS, dir);
    if (!existsSync(folder)) continue;
    const names = readdirSync(folder);
    const old = names.find((n) => n.startsWith('old.'));
    const neu = names.find((n) => n.startsWith('new.'));
    if (!old || !neu) continue;
    const ext = old.slice(old.lastIndexOf('.') + 1).toLowerCase();
    if (!READERS[ext]) continue;
    out.push({ id: dir, folder, old: join(folder, old), new: join(folder, neu), ext });
  }
  return out;
}

/** The comparison of a pair, at the default sensitivity and at every slider position. */
async function run(engine, pair) {
  const read = (file) => READERS[file.slice(file.lastIndexOf('.') + 1).toLowerCase()](new Uint8Array(readFileSync(file)));
  let oldRead, newRead;
  try {
    oldRead = await read(pair.old);
    newRead = await read(pair.new);
  } catch (error) {
    // A picture that is refused (too large, damaged): the message is the answer.
    return [{ sensitivity: 'default', cards: [{ refusal: error.message }], findings: [] }];
  }
  const model = (side, read_) => ({
    kind: 'image',
    format: pair.ext,
    details: { name: side, sizeBytes: 0, format: pair.ext, dimensions: read_.size },
    pixels: read_.pixels,
  });
  const oldPicture = model('old', oldRead), newPicture = model('new', newRead);
  const first = engine.compare.compareImagePixels(oldPicture, newPicture);
  const out = [{ sensitivity: 'default', cards: first.cards, findings: first.comparison.findings }];
  for (const position of positions) {
    const sensitivity = cutoffAt(position);
    const next = engine.compare.regroupImagePixels(oldPicture, newPicture, first.comparison, sensitivity);
    out.push({ sensitivity, cards: next.cards, findings: next.comparison.findings });
  }
  return out;
}

/** The two results are the same when their cards and their areas are the same. */
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

const pairs = picturePairs();
let differences = 0;
let comparisons = 0;
for (const pair of pairs) {
  const mine = await run(now, pair);
  const theirs = await run(before, pair);
  const bad = mine.filter((r, k) => !same(r, theirs[k]));
  comparisons += mine.length;
  if (bad.length) {
    differences += bad.length;
    console.log(`${pair.id}: ${bad.length} differences of ${mine.length} (at ${bad.map((b) => b.sensitivity).join(', ')})`);
    for (const b of bad.slice(0, 2)) {
      const k = mine.indexOf(b);
      console.log(`  the new cards: ${JSON.stringify(b.cards).slice(0, 400)}`);
      console.log(`  the old cards: ${JSON.stringify(theirs[k].cards).slice(0, 400)}`);
    }
  } else {
    console.log(`${pair.id}: ${mine.length} comparisons, the same`);
  }
}
console.log(`\n${pairs.length} pairs, ${positions.length + 1} positions each, ${comparisons} comparisons, ${differences} differences`);
process.exit(differences ? 1 : 0);
