// Measures the picture engine's stages in Node (Stage 10 Part D2): the reading of each file
// (decode, colour, reduction), the alignment, the frame (the area average and the sharpness
// matching of decision 124), the difference map, the grouping and the crops.
//
// The pairs are the arguments: a folder of answer-key/pairs or of tools/browser-checks/pairs.
//
//   node scripts/measure-picture-speed.mjs img-22-over-50mp
//   node scripts/measure-picture-speed.mjs --rounds 3 speed-12-mp-picture
//   node scripts/measure-picture-speed.mjs --slider img-real-01     (the regroup at each cut-off)
//
// The load the machine was under is not printed here: read it with `uptime` before the run and
// write it next to the numbers in the report.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { useDecoder } from '../packages/engine/src/readers/raster/browser.ts';
import { sharpDecoder } from '../packages/engine/src/readers/raster/sharp-decoder.node.ts';
import { readPng } from '../packages/engine/src/readers/png/read.ts';
import { readJpg } from '../packages/engine/src/readers/jpg/read.ts';
import { readWebp } from '../packages/engine/src/readers/webp/read.ts';
import { align } from '../packages/engine/src/compare/pictures/align.ts';
import { comparisonFrame, regroupPictures } from '../packages/engine/src/compare/pictures/compare.ts';
import { cutoffByte, differenceMap } from '../packages/engine/src/compare/pictures/measure.ts';
import { SENSITIVITY, SENSITIVITY_MIN, SENSITIVITY_MAX } from '../packages/engine/src/compare/pictures/settings.ts';
import { compareImagePixels } from '../packages/engine/src/compare/image.ts';
import { crop } from '../packages/engine/src/compare/pictures/crop.ts';

// JPEG and WebP are decoded by the browser on the site; here, sharp stands in (decision 89).
useDecoder(sharpDecoder);

const args = process.argv.slice(2);
const option = (name, fallback) => { const i = args.indexOf(name); if (i < 0) return fallback; const [v] = args.splice(i, 2).slice(1); return v; };
const rounds = Number(option('--rounds', '1'));
const slider = args.includes('--slider');
const pairs = args.filter((a) => !a.startsWith('--'));

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ROOTS = [join(ROOT, 'answer-key/pairs'), join(ROOT, 'tools/browser-checks/pairs')];
const READERS = { png: readPng, jpg: readJpg, webp: readWebp };

/** The milliseconds since the start, with two decimals. */
const since = (start) => `${(performance.now() - start).toFixed(0)} ms`;
/** The two files of a pair folder, with the format each is in. */
function pairFiles(dir) {
  const names = readdirSync(dir);
  const side = (which) => {
    const name = names.find((n) => n.startsWith(`${which}.`));
    return name ? { name, ext: name.slice(name.lastIndexOf('.') + 1).toLowerCase() } : undefined;
  };
  return { old: side('old'), new: side('new') };
}

for (const pair of pairs) {
  const dir = ROOTS.map((r) => join(r, pair)).find((d) => existsSync(d));
  if (!dir) { console.log(`${pair}: not found`); continue; }
  const files = pairFiles(dir);
  for (let run = 1; run <= rounds; run++) {
    const started = performance.now();
    const oldBytes = new Uint8Array(readFileSync(join(dir, files.old.name)));
    const newBytes = new Uint8Array(readFileSync(join(dir, files.new.name)));
    const t0 = performance.now();
    const oldRead = await READERS[files.old.ext](oldBytes);
    const t1 = performance.now();
    const newRead = await READERS[files.new.ext](newBytes);
    const t2 = performance.now();
    const oldPixels = oldRead.pixels, newPixels = newRead.pixels;
    const mp = (p) => ((p.width * p.height) / 1e6).toFixed(2);
    console.log(`${pair} run ${run}: read old ${(t1 - t0).toFixed(0)} ms (${mp(oldPixels)} MP${oldRead.reducedFrom ? ', reduced' : ''}), read new ${(t2 - t1).toFixed(0)} ms (${mp(newPixels)} MP${newRead.reducedFrom ? ', reduced' : ''})`);

    // The stages of the comparison, one by one (the same calls the engine makes).
    const cut = cutoffByte(SENSITIVITY);
    const jpeg = files.old.ext === 'jpg' || files.new.ext === 'jpg';
    const t3 = performance.now();
    const alignment = align(oldPixels, newPixels, { cut });
    const t4 = performance.now();
    const frame = comparisonFrame(oldPixels, newPixels, alignment);
    const t5 = performance.now();
    const map = differenceMap(frame.matched?.old ?? oldPixels, frame.matched?.new ?? newPixels, frame, () => {}, jpeg);
    const t6 = performance.now();
    const grouped = regroupPictures(oldPixels, newPixels, { findings: [], differenceMap: map, frame, ...(alignment ? { alignment } : {}) }, {
      oldSize: oldRead.size, newSize: newRead.size, colourInBlocks: jpeg,
    });
    const t7 = performance.now();
    for (const f of grouped.findings) { crop(oldPixels, f.oldRegion); crop(newPixels, f.newRegion); }
    const t8 = performance.now();
    console.log(`  align ${(t4 - t3).toFixed(0)} ms | frame ${(t5 - t4).toFixed(0)} ms | map ${(t6 - t5).toFixed(0)} ms | group ${(t7 - t6).toFixed(0)} ms | crops ${(t8 - t7).toFixed(0)} ms | areas ${grouped.findings.length} | move ${alignment ? alignment.frame + ' ' + alignment.degrees.toFixed(1) + ' deg ' + alignment.scale.toFixed(3) : 'none'}`);

    // The whole comparison as the engine does it (the crops included).
    const t9 = performance.now();
    const { cards } = compareImagePixels(
      { kind: 'image', format: files.old.ext, details: { name: files.old.name, sizeBytes: oldBytes.length, format: files.old.ext, dimensions: oldRead.size }, pixels: oldPixels },
      { kind: 'image', format: files.new.ext, details: { name: files.new.name, sizeBytes: newBytes.length, format: files.new.ext, dimensions: newRead.size }, pixels: newPixels },
      undefined, undefined,
    );
    const t10 = performance.now();
    console.log(`  the whole comparison ${(t10 - t9).toFixed(0)} ms (${cards.length} cards), the whole run ${((t10 - started) / 1000).toFixed(2)} s`);

    if (slider) {
      // The regroup at each cut-off of the slider: the kept map, grouped again.
      const comparison = { findings: [], differenceMap: map, frame, ...(alignment ? { alignment } : {}) };
      for (const s of [0.5, 0.3, 0.1235, 0.08, 0.05, 0.039, 0.02, 0.01]) {
        const at = performance.now();
        const next = regroupPictures(oldPixels, newPixels, comparison, {
          oldSize: oldRead.size, newSize: newRead.size, colourInBlocks: jpeg, sensitivity: s,
        });
        console.log(`  regroup at ${s}: ${(performance.now() - at).toFixed(0)} ms (${next.findings.length} areas)${s < SENSITIVITY_MIN ? ' (below the slider floor)' : ''}`);
      }
      console.log(`  the slider runs from ${SENSITIVITY_MIN} to ${SENSITIVITY_MAX}`);
    }
  }
}
