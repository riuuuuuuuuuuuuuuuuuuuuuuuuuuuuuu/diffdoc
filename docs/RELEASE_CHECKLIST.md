# The release checklist

**What this is:** every command a release of DiffDoc needs, in the order it needs them, with what
each one must say to pass. Every command here exists in the repository today (Stage 11 Part A,
2026-11-21); nothing is invented. **The list is run by hand, one command at a time, on an idle
machine, with the load written next to every number** (the lesson of Stage 10, decision 191 (e)).
The baseline of the day Part A ran every line of it is in `review-shots/s11-a.md`.

**The rules of the list:**

- **One heavy command at a time.** Nothing runs in the background while another check runs.
- **A command that fails is written down as it failed**, with the exact failing line. It is not
  fixed here and it is not skipped.
- **No bound is raised and no wait is lengthened** to make a command pass. The after-Cancel memory
  reading is the one that is run again when it fails once (the owner's rule, Stage 10 decision 192).
- **The site's code is not changed** by a release. A release is these commands and nothing else.

## 0. Before anything: the machine

    npm install                                     # the pre-commit hook too (core.hooksPath)
    npx playwright install chromium                 # Playwright is not a repo dependency
    export PLAYWRIGHT=~/.npm/_npx/<hash>/node_modules/playwright/index.mjs

- `npm install` says nothing about an error; the hook is enabled by it (`.githooks/pre-commit`).
- Playwright's browser must be installed, or every browser check below fails at once with a
  "browser not found" error. `PLAYWRIGHT` may point at any copy of Playwright's `index.mjs`.

**The load:** write `uptime` down before every command below. The machine's own speed changes by a
factor of two between sessions (Stage 10, decision 191 (e)), so a number without the load beside
it cannot be compared with a number from another day.

## 1. The code: the typecheck, the tests and the answer key

    npm run check

- **What it must say:** the typecheck is silent, the engine and the web tests pass, and the answer
  key ends with its summary line:
  `Missed changes: 0   False alarms: 0   (163 pairs scored)`.
- `npm run check` is the typecheck, the tests and the answer key. The build's own check is step 4.
- **It is not a release on its own:** the slow pairs (step 2) are not in it.

## 2. The slow pairs

    npm run eval:slow

- **What it must say:** the same summary line, for the slow pairs only:
  `Missed changes: 0   False alarms: 0   (3 slow pairs scored)` — the three slow pairs are
  `img-22-over-50mp`, `md-06-too-complex-links` and `md-07-too-complex-nesting`
  (`answer-key/scored-slow.json`).
- **They are not in `npm run eval`**, so a release that runs only step 1 has proved much less than
  it looks.

## 3. The two fetched files

    node scripts/fetch-pdf-font.mjs
    node scripts/fetch-ocr-model.mjs

- **What they must say:** one line of the file's own size for each file, with its path:
  `.../answer-key/.cache/pdf-font/NotoSans-Regular.ttf: 431,364 bytes`,
  `.../answer-key/.cache/pdf-font/OFL.txt: 4,396 bytes`,
  `.../answer-key/.cache/ocr/eng.traineddata.gz: 10,923,060 bytes`,
  `.../answer-key/.cache/ocr/COPYING: 691 bytes`.
- Both scripts check the SHA-256 of what they download against the hash recorded in the script, so
  a wrong or truncated download is never used. When the file is already in the cache and its bytes
  are the expected ones, nothing is downloaded and the same four lines are printed.
- **Neither file is in the repository.** A release needs both: without the model the reading of
  scanned pages does not work, and without the font the PDF report does not work.

## 4. The build, and the release check

    npm run build
    node scripts/check-release.mjs

- **`npm run build` must say:** the Vite build's own lines, and then the two lines of
  `scripts/check-build.mjs`:
  `The site carries no Node code: no sharp, no Node drawing, no Node reading engine, no Node built-in.`
  and `The site carries none of jsPDF's optional extras: html2canvas, dompurify, canvg, core-js.`
- **`node scripts/check-release.mjs` must say:** the four files of the built site, with their sizes:
  `tesseract/eng.traineddata.gz`, `tesseract/LICENSE.tessdata`, `fonts/NotoSans-Regular.ttf` and
  `fonts/OFL-NotoSans.txt`. It **fails** (exit 1) with a plain message naming what is missing, and
  it prints the four paths it looked for.
- **It also enforces the 13.3 rule** (Stage 13 Part I2, the owner's answer 13.34): it must end with
  `And no new "new Function", "Function(", "eval(", "innerHTML" (the 13.3 rule, 13.34): 26 in all,
  each in a file of the allow-list and within its count:` and the seven files of the allow-list. It
  **fails** (exit 1) when one of the four strings is in a file that is not on the allow-list (above
  all DiffDoc's own code), or when a file holds one of them more often than the allow-list says.
- The build itself only **warns** when a fetched file is missing, so this check is the gate: a site
  without the four files is never deployed.
- **The deploy build runs exactly this**: `netlify.toml` (Stage 11 Part H1, SPEC decision 205)
  holds the build command of the host, and it ends with `node scripts/check-release.mjs`, so a
  deploy **fails** when one of the four files is missing. Section 9 has the whole command.

## 5. The browser checks

Every one of them serves the built site (`vite preview`, which sends the Content-Security-Policy as
an HTTP header) and drives a real Chromium. **Each one exits 0 and prints no line with `FAIL` in
it.** They are not part of `npm run check`, so a release runs them by hand.

**They also run in CI every night** (`.github/workflows/nightly.yml`, Stage 11 Part H1): the ones of
this section in Chromium, one after another, with the stress suite in Node mode. **The nightly run
is not the release gate**: the release gate is this list, run by hand on the day, on the release
machine. What the nightly does **not** run, and why, is written down in
`tools/browser-checks/README.md` ("The nightly run") and in section 5.24 below.

**Nine of them also run in Firefox and in WebKit (not real Safari)** (Stage 11 Part E, SPEC
decision 200, and Stage 11 Part F, decision 201): `walk.mjs`, `exports.mjs`, `switches.mjs`,
`svg-site.mjs`, `ocr-site.mjs`, `picture-drag.mjs` and `slider-focus.mjs` took
**`--browser chromium|firefox|webkit`** (chromium is the default) in Part E, and **`keyboard.mjs`
and `a11y.mjs`** take the same option in Part F. (`box-symbols.mjs` is Chromium's, and
`forced-colours.mjs` is Chromium's own high contrast mode.)

| # | Command | What it must say |
| --- | --- | --- |
| 5.1 | `node tools/browser-checks/safety.mjs` | `SAFETY CHECK PASSED`, and one line per pair ending in `OK` (the 40 hostile pairs and `pdf-28`) |
| 5.2 | `node tools/browser-checks/privacy.mjs` | no request outside our own origin, the self-test fails as it must, and the cold offline proof ends in the clear message |
| 5.3 | `node tools/browser-checks/exports.mjs` | `Every export matches the screen, on every screen and in both colours.` and the count line `N checks, all passed.` |
| 5.4 | `node tools/browser-checks/svg-site.mjs` | no `FAIL` line; the SVG pairs of the answer key all pass |
| 5.5 | `node tools/browser-checks/ocr-site.mjs` | no `FAIL` line; the scanned pairs are read in the browser and the cards are the answer key's |
| 5.6 | `node tools/browser-checks/walk.mjs` | `Every change is walked end to end, in every view, on a desktop and a phone.` and `N checks passed.` |
| 5.7 | `node tools/browser-checks/filters.mjs` | `The filters, the swap rows and Raw Changes are right, on every screen and in both colours.` |
| 5.8 | `node tools/browser-checks/text-view-search.mjs` | `Text View and the search are right, on every screen and in both colours.` |
| 5.9 | `node tools/browser-checks/switches.mjs` | `The switches, the hidden lines and the slider's hidden line are right, on every screen and in both colours.` |
| 5.10 | `node tools/browser-checks/page-views.mjs` | no `FAIL` line; the five page views of a PDF, on a desktop and a phone, in light and in dark |
| 5.11 | `node tools/browser-checks/word-pictures.mjs` | no `FAIL` line; the Word picture cards and the picture placeholder rows |
| 5.12 | `node tools/browser-checks/word-layout.mjs` | no `FAIL` line; the Page layout changed card of a Word file |
| 5.13 | `node tools/browser-checks/picture-drag.mjs` | no `FAIL` line; a drag moves both pictures in Overlay and in Side by Side |
| 5.14 | `node tools/browser-checks/slider-focus.mjs` | `Slider focus kept on every move, desktop and phone.` |
| 5.15 | `node tools/browser-checks/csp-header.mjs` | no `FAIL` line; the policy is an HTTP header on every response, `eval` is blocked and WebAssembly compiles |
| 5.16 | `node tools/browser-checks/markdown-limit.mjs` | `MARKDOWN LIMIT CHECK PASSED`; the 1 MB Markdown file is compared and the worst one ends in our own message |
| 5.17 | `node tools/browser-checks/svg-drawing.mjs` | `SVG drawing check passed`; the browser's drawing and Node's agree on the areas of every SVG pair |
| 5.18 | `node tools/browser-checks/decoders.mjs` | no `FAIL` line; the JPEG and WebP decoders agree with Node's, and the cut-off files give the damaged message |
| 5.19 | `node tools/browser-checks/keyboard.mjs` | `Every control is reached with Tab, every stop shows a ring, and nothing traps the focus.` and `N checks passed.`; every stop's role, name and measured ring is printed |
| 5.20 | `node tools/browser-checks/a11y.mjs` | `Every control has a name, every label is there, and every colour passes the contrast rule.` and `N checks passed.`; axe-core finds no violation |
| 5.21 | `node tools/browser-checks/box-symbols.mjs` | `Every change box carries its symbol, in the type's own colours, inside the box.` and `N checks passed.` |
| 5.22 | `node tools/browser-checks/forced-colours.mjs` | `Every control keeps its focus ring in the forced-colours mode.` and `N checks passed.` (Stage 11 Part G1, decision 202: the check **fails** when a control has no ring; the controls without a border of their own are listed and are not a fault) |
| 5.22b | `node tools/browser-checks/dark-mode.mjs` | `Every text colour of every screen passes the contrast rule in the dark mode.` and `N checks passed.` (Stage 11 Part G1: every screen in the dark colour scheme, on a desktop and on a phone, with a screenshot of each) |

### 5.23 The same checks in Firefox and in WebKit (not real Safari)

    node tools/browser-checks/walk.mjs --browser firefox --out review-shots/<name>
    node tools/browser-checks/walk.mjs --browser webkit --out review-shots/<name>
    node tools/browser-checks/switches.mjs --browser firefox --out review-shots/<name>
    node tools/browser-checks/switches.mjs --browser webkit --out review-shots/<name>
    node tools/browser-checks/svg-site.mjs --browser firefox --out review-shots/<name>
    node tools/browser-checks/svg-site.mjs --browser webkit --out review-shots/<name>
    node tools/browser-checks/ocr-site.mjs --browser firefox --out review-shots/<name>
    node tools/browser-checks/ocr-site.mjs --browser webkit --out review-shots/<name>
    node tools/browser-checks/picture-drag.mjs --browser firefox
    node tools/browser-checks/picture-drag.mjs --browser webkit
    node tools/browser-checks/slider-focus.mjs --browser firefox --out review-shots/<name>
    node tools/browser-checks/slider-focus.mjs --browser webkit --out review-shots/<name>
    node tools/browser-checks/exports.mjs --browser firefox --only <pair> --out review-shots/<name>
    node tools/browser-checks/exports.mjs --browser webkit --only <pair> --out review-shots/<name>
    node tools/browser-checks/keyboard.mjs --browser firefox --out review-shots/<name>
    node tools/browser-checks/keyboard.mjs --browser webkit --out review-shots/<name>
    node tools/browser-checks/a11y.mjs --browser firefox --out review-shots/<name>
    node tools/browser-checks/a11y.mjs --browser webkit --out review-shots/<name>
    node tools/browser-checks/dark-mode.mjs --browser firefox --out review-shots/<name>
    node tools/browser-checks/dark-mode.mjs --browser webkit --out review-shots/<name>

- **What it must say:** the same as in Chromium, **except for the two differences that are written
  down** in `review-shots/s11-e.md` and are **not site bugs**:
  - **WebKit:** Playwright's own screenshot helper puts an inline `<style>` element into the page
    before a screenshot, and WebKit reports it against our policy (`style-src-elem inline`) while
    Chromium and Firefox do not. Every run that takes a screenshot reports it, line for line.
  - **Firefox:** the browser asks every page for a favicon, and the **HTML export's own strict
    policy** refuses it, so the export's check line reports a policy violation and a console error
    in Firefox. The exported file itself makes no request.
  - **These two are written down, not hidden, and they are never "fixed" by weakening a check.**
- **The full `exports.mjs` run stays Chromium** (about an hour). Firefox and WebKit run it with
  `--only` and a few pairs per format.
- **WebKit needs system libraries** this machine does not have. On a machine with them
  (`sudo npx playwright install-deps webkit`), nothing extra is needed; `review-shots/s11-e.md`
  section 1 says what was done here without root.
- **Firefox and WebKit are browsers to try, not a gate for the release**: the release gate is
  Chromium, and the two other browsers are the coverage the ROADMAP asks for.

### 5.24 What the nightly run in CI does not run, and why

The nightly run (`.github/workflows/nightly.yml`) runs **the browser checks of this section in
Chromium** (5.1 to 5.22b) and **the stress suite in Node mode**. These are the ones it does
**not** run:

| What | Why |
| --- | --- |
| **5.23: the same checks in Firefox and in WebKit (not real Safari)** | The release gate is Chromium. The two other browsers need two more browser installations (WebKit's system libraries are missing on the development machine, and they are not on the CI runner either), and they are the coverage the ROADMAP asks for, run by hand. A nightly signal about them would cost two more browser installs for a check that is not a gate. |
| **Section 7: the after-Cancel memory reading (`pdf-pages.mjs`)** | Its bound is about **the renderer's memory on the machine that runs it**, and the owner's rule is that it is judged on the release machine and **run again if it fails once**. A number about a CI runner says nothing about the release machine, so it stays a hand-run check. |
| **The stress suite's browser mode** (`--mode browser`) | The Node mode is the nightly's: it is every case, and it needs no browser. The browser mode is a sample through the built site and is run by hand before a release. |
| **Step 2: `npm run eval:slow`** (the three slow pairs) | It is not a browser check. One of the three pairs is over 50 megapixels, and it is run by hand before a release. |
| **Step 8: the owner's phone test** | It is run by the owner, on his own two Android phones, with a stopwatch. Nothing can run it for him. |

**The search check (5.8) was repaired on 2026-11-21** (`review-shots/s11-d.md` section 3, SPEC
decision 197 (d)): the check clicked a card inside a group it had itself closed a moment earlier
(the group's row opens by itself when the current change is one of its places, SPEC decision
174 (b)). **Only that step changed**, no assertion was removed, and the check runs whole with
**192 ok and 0 failed**. The site's code was not changed.

**The exports check hangs on `md-03-bold-added` on some runs** (Stage 10 Part F2). **The hang did
not come back in the 20 runs of 2026-11-21** (0 hung in 20 runs, `review-shots/s11-a.md` section 4:
10 on master and 10 on the branch), so the run of the day is **not expected** to hang; **a run that
does not finish is still a failure**, and it is written down as one. The check is never weakened
and no wait is raised (the owner's rule). **The whole check takes about an hour** (measured:
7,046 checks in 53 minutes on 2026-11-21), so it is given a longer command limit than the others.

## 6. The stress suite

    node tools/stress/run.mjs --mode node
    node tools/stress/run.mjs --mode browser

- **What they must say:** the summary of the run with the **seed printed with it**, and **no FAIL
  line**: every case ends in one of our messages or in a result, inside 120 s and 1 GB.
- The Node mode runs the 168 fixed cases and the browser mode a sample of them through the built
  site (measured on 2026-11-21: **5 min 27 s** and **1 min 57 s**; the suite's own README says
  about 20 minutes for the longer `--minutes 20` run).
- **The browser mode needs `PLAYWRIGHT`** (step 0). Without it the run fails at once with
  `Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'playwright' imported from tools/stress/run.mjs`
  (measured on 2026-11-21). The Node mode does not.
- **The stress suite is not part of `npm run check` and not part of the answer key**: it is the
  wider net, and a release runs it by hand.

## 7. The after-Cancel memory reading

    node tools/browser-checks/pdf-pages.mjs

- **What it must say:** the memory of the renderer before the read, at the peak, 3 s, 15 s and 30 s
  after the Cancel, with the garbage collection forced and without it, judged against the bound
  `base + max(60, 0.2 x (peak - base))`. **The reading is judged on the 30 s one** (the owner's
  decision of 2026-11-21): the renderer gives the memory back by itself at about 30 s (SPEC
  decision 192), and the 3 s and 15 s readings are printed as well.
- **If it fails once, it is run again** (the owner's rule, Stage 10 decision 192) and **both runs
  are written down**. The bound is never raised and the check is never skipped.
- The check needs no `npm run build`; it builds its own harness page.

## 8. The owner's phone test

**The owner's, Stage 11 Part E** (the plan's section 2.3): the owner's two Android phones (a
**Motorola Edge 50 Pro** and an older **Moto G60**), each item **timed twice on each phone**, with
each phone's browser and version written down. The items are a 12 MP photo pair, a switch
re-compare on a 300-page Word file, a 1 MB Markdown file and the reading of a scan.

**The sheet is `docs/PHONE_TEST.md`**, and it is the sheet the owner follows: which page to open
(the built site on the owner's own computer over the same Wi-Fi, with the exact command, **or Part
H's preview link**), which files to use (each named, and how to build the two made on demand), what
to tap, what to time with a stopwatch, and a blank table for each phone.

**The phone figures are never promised on the site** before they are measured.

## 9. The deploy build and the check in CI

**The deploy build (Netlify).** The host's build settings are in `netlify.toml` (Stage 11 Part H1,
SPEC decision 205), and the build command is, in this order:

    npm ci --include=dev
    node scripts/fetch-pdf-font.mjs
    node scripts/fetch-ocr-model.mjs
    npm run build
    node scripts/check-release.mjs

- **What it must say:** the four fetched files with their sizes (step 4), and then the built site
  must hold all four of them. **The last command FAILS (exit 1)** when the font, the reading model
  or either licence is missing, so **a site without them is never deployed**. This is the owner's
  answer of 2026-11-20 (the plan's section 10 item 2).
- The folder to publish is **`apps/web/dist`**, and the built site holds **`_headers`** at its root
  (Vite copies `apps/web/public/_headers` into the build), so the host sends the
  Content-Security-Policy as an HTTP header on every response. The header file is used **as it
  is**; nothing of the policy is written twice.
- The Node version is pinned in `netlify.toml` (`NODE_VERSION`), the same version the CI workflows
  use.
- **The owner's own steps** (making the account, connecting the repository, the first deploy, the
  previews) are in **`docs/NETLIFY_SETUP.md`**, in plain words, with what he will see on each
  screen. **No step asks him for a password, a token or a key**, and nothing in this repository
  holds one.

**The check in CI.**

| Workflow | When | What it runs | Secret |
| --- | --- | --- | --- |
| `.github/workflows/check.yml` | **every push and every pull request** | `npm ci --include=dev`, **the two fetches** (`node scripts/fetch-pdf-font.mjs` and `node scripts/fetch-ocr-model.mjs`), and `npm run check` (the typecheck, the engine and web tests, and the answer key) | none |
| `.github/workflows/nightly.yml` | **once a night (02:00 IST)** and by hand from the Actions tab | the build, the release check, Playwright's Chromium, **the stress suite in Node mode** and **the browser checks of section 5 in Chromium** | none |

- **What the nightly does not run, and why, is written down in section 5.24.**
- **The two fetches are in `check.yml` on purpose** (measured on 2026-11-23 in a clean copy of the
  repository, the way GitHub's machine sees it): **without the reading model the check FAILS**, because
  three of the engine's tests read a scanned page (`packages/engine/src/compare/recompare.test.ts:80`
  and two in `packages/engine/src/readers/pdf/ocr-rules.test.ts`). The file they need is
  `answer-key/.cache/ocr/eng.traineddata.gz`, and the engine says so at
  `packages/engine/src/readers/pdf/ocr.node.ts:28`. With the two fetches the same run passes (843
  tests, 843 pass, 0 fail; the answer key at 0 / 0).
- The nightly run can be started by hand from the Actions tab ("Run workflow"), which is how the
  slow checks are run on the day of a release.

---

**What a release is:** steps 1 to 8, on the day, with the results written down, and the deploy build
of section 9 green (the site's own gate: the font, the model and their licences are all there). The
baseline of the day Part A ran every line of this list is `review-shots/s11-a.md`; the launch runs
the whole list again on the day (Stage 11 Part I).
