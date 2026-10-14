# Browser checks

Real-page checks: they open the built site in a real browser (Chromium,
through Playwright), drop in each pair, and print what the result screen
says. They are slow, so they are not part of `npm run check`. Run them by
hand before a stage is signed off.

For each pair the run prints the summary line, the change cards, the quiet
notices and the File details panel, and saves a screenshot of the result
(and of Redline when the pair has one). It also checks that nothing was
fetched from outside our own origin, that the Content-Security-Policy
reported no violation, that the console has no errors, and that the File
details panel fits the screen and is not inside the change list. It exits
with code 1 if any of those fail.

## Setup

Playwright is not a dependency of the repo. Install it once, anywhere, with
its browser:

    npx playwright install chromium

Then either have `playwright` resolvable from this folder, or point
`PLAYWRIGHT` at its `index.mjs`, for example:

    export PLAYWRIGHT=~/.npm/_npx/<hash>/node_modules/playwright/index.mjs

## Run

    npm run build
    node tools/browser-checks/make-pdfs.ts      # only for the generated PDF pairs
    node tools/browser-checks/run.mjs docs/screenshots/part-d \
      answer-key/pairs::text-01-words-edited \
      answer-key/pairs::md-03-bold-added \
      answer-key/pairs::docx-06-header-edited \
      answer-key/pairs::pdf-04-page-added

Each job is `<folder>::<pair>`; the pair folder holds `old.<ext>` and
`new.<ext>` (or names ending `_old.<ext>` and `_new.<ext>`, to test real file
names). Put `cancel:` in front of a job to click Cancel while the files
are read (use `tools/browser-checks/pairs::pdf-large-cancel`).

Options: `--phone` (a 390 px wide screen), `--dark` (dark colour scheme),
`--label <name>` (added to every screenshot name), `--dist <dir>` (the built
site, default `apps/web/dist`).

## Generated files

`make-pdfs.ts` writes four PDF pairs to `tools/browser-checks/pairs/`: a
locked file, a 301-page file, a page with no text, and a 2 MB, 300-page file
for the Cancel check. They are built the same way every time and are
git-ignored, so no large file is committed. Screenshots go under
`docs/screenshots/`, which is git-ignored too.
