// One stress case, in its own process (Stage 10 Part C3).
//
//   node --max-old-space-size=1024 tools/stress/one.mjs <oldFile> <newFile>
//
// The old file is the answer key's own file of the format; the new file is the hostile one.
// The outcome must be a refusal with one of our messages, or a result. Anything else is a failure,
// and the error is printed so the run can say what it was.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const { compareFiles } = await import(join(ROOT, 'packages/engine/src/compare.ts'));
// A Markdown pair is compared with the reading limit of SPEC Stage 10 decision 188, the way
// the site does it: the reading runs in a worker thread, so a file that takes too long is
// stopped and the message of ours is shown.
const { compareWithMarkdownLimit } = await import(join(ROOT, 'packages/engine/src/compare/markdownLimit.node.ts'));
const { checkFiles } = await import(join(ROOT, 'packages/engine/src/index.ts'));
const { MESSAGES } = await import(join(ROOT, 'packages/engine/src/model/messages.ts'));
const { LIMITS } = await import(join(ROOT, 'packages/engine/src/model/limits.ts'));
// JPEG and WebP are decoded by the browser on the site; here sharp stands in (Stage 5 decision 89),
// the way the answer key's own run does it.
const { useDecoder } = await import(join(ROOT, 'packages/engine/src/readers/raster/browser.ts'));
const { sharpDecoder } = await import(join(ROOT, 'packages/engine/src/readers/raster/sharp-decoder.node.ts'));
useDecoder(sharpDecoder);

/**
 * Every message of messages.ts, so a refusal with a message of ours is told apart from another
 * error. The messages that take a number are made with the numbers the engine can produce: every
 * limit of limits.ts, the sizes around them, the page counts and the extensions.
 */
export function ourMessages() {
  const messages = new Set();
  for (const value of Object.values(MESSAGES)) if (typeof value === 'string') messages.add(value);
  const limits = Object.values(LIMITS).filter((n) => typeof n === 'number');
  const sizes = new Set([0, 1, 999, 12_345, 1_000_000, 2_500_000, 10_000_000, 10_100_000, 51_000_000, 53_000_000, 110_000_000]);
  for (const bytes of sizes) {
    for (const limit of limits) {
      try { messages.add(MESSAGES.fileTooLarge(bytes, limit)); } catch { /* not a size message */ }
    }
  }
  for (const pages of [1, 2, 51, 100, 301, 412, 1000]) {
    messages.add(MESSAGES.tooManyPages(pages));
    messages.add(MESSAGES.tooManyPagesWord(pages));
    messages.add(MESSAGES.tooManyScannedPages(pages));
  }
  for (const extension of ['csv', 'json', 'html', 'log', 'doc', 'xls', 'pptx']) messages.add(MESSAGES.unsupportedFormat(extension));
  return messages;
}

const [oldPath, newPath] = process.argv.slice(2);
const name = (path) => path.split('/').pop();
const oldFile = { name: name(oldPath), bytes: new Uint8Array(readFileSync(oldPath)) };
const newFile = { name: name(newPath), bytes: new Uint8Array(readFileSync(newPath)) };

try {
  const intake = checkFiles(oldFile, newFile);
  if (intake.kind === 'refused') {
    console.log(JSON.stringify({ outcome: intake.message && ourMessages().has(intake.message) ? 'refused' : 'FAIL', detail: intake.message }));
  } else {
    const result = intake.old === 'md' && intake.new === 'md'
      ? await compareWithMarkdownLimit(oldFile, newFile, {})
      : await compareFiles(oldFile, newFile, {});
    if (result.kind === 'refused') {
      console.log(JSON.stringify({ outcome: ourMessages().has(result.message) ? 'refused' : 'FAIL', detail: result.message }));
    } else {
      console.log(JSON.stringify({ outcome: 'result', detail: `${result.changes.length} changes` }));
    }
  }
} catch (error) {
  console.log(JSON.stringify({ outcome: 'FAIL', detail: `${error?.constructor?.name ?? 'Error'}: ${String(error?.message ?? error).slice(0, 200)}` }));
}
