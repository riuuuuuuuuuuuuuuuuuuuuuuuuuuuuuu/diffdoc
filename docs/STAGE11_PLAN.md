# Stage 11 plan: test it, polish it, launch it

**State (2026-11-22: Part H1 is built: the deploy build, the check in CI, and the guide for the owner.)** Branch `claude/s11-h1` from master (`86dc38d`). **Everything in this part can be done from the repository, and it is done**: the **deploy configuration** (`netlify.toml`, new, at the root) holds the build command, which does, **in order**, `npm ci --include=dev`, the two fetches (the report's font, the reading model), `npm run build` and **`node scripts/check-release.mjs`**, so **the deploy FAILS when the font, the model or a licence is missing** (the owner's answer of 2026-11-20); the folder to publish is `apps/web/dist` and the Node version is pinned (`22.23.2`, the version the repo uses). **The deploy build is proved twice in a clean copy of the repository** (a `git worktree`, removed afterwards): the exact command **ended with exit 0**, and it was then run again **with the font's fetch made to fail** (a wrong path in the temporary copy, not committed), so the build **ended with exit 1** and named the missing file (`fonts/NotoSans-Regular.ttf is missing (the font of the PDF report (Noto Sans Regular))`) and printed the four paths it looked for. **The built site holds `_headers` at its root**, so the host sends the policy as an HTTP header from it, and **the header file is used AS IT IS**. **The check in CI** is two workflows (`.github/workflows/`): **`check.yml`** runs `npm ci --include=dev`, **the two fetches** (the report's font and the reading model, which the engine's own tests need) and `npm run check` on **every push and every pull request**, and **`nightly.yml`** runs once a night (02:00 IST) and by hand: the build, Playwright's Chromium, the **stress suite in Node mode** and **the browser checks of the release checklist in Chromium**; **what the nightly does not run, and why, is written down** in the checklist (5.24) and in `tools/browser-checks/README.md`. **Neither workflow needs a secret.** **The guide for the owner** (`docs/NETLIFY_SETUP.md`, new) is his own steps in plain words, with what he will see on each screen; **it asks him for nothing but the site's address at the end, and no step asks him for a password, a token or a key.** **No site's code changed, no `expected.json` changed, the policy and the build are unchanged, and the 163 scored pairs are at 0 / 0.** SPEC decision 205 holds it all, and the report is `review-shots/s11-h1.md`. **Part H2 (the live checks, after the owner has connected Netlify) is next; Part I is not started.**

**State (2026-11-22: Part G3 is built: the owner's picks from the mockup list, and the one unused message removed.)** Branch `claude/s11-g3` from master (`49d8626`). **The owner named the differences of the mockup list to fix** (`review-shots/s11-g2.md` section 1.2), and **four of them are fixed**: **the two badges have the mockup's own tints again** (`#ffc9c8` and `#a6e5c8`, the badges' own tints; the tints of the changed words and of the marks are not touched), and **the ink on them passes the contrast rule in the light scheme and in the dark one** (5.71:1 and 4.98:1 in the light one, 4.81:1 and 6.08:1 in the dark one; before, the light ones were 4.11:1 and 2.92:1 and were under the rule); **the headline is heavier and a little bigger** (the mockup's and the site's own were measured the same way at 1024 px: the ink is now 8 px, and the stroke is 0.211 of the ascender, the mockup's own 0.212; the size is one step up, 44.8 px to 48 px, and it is one line at 390 px); **the top bar of the home screen is the mockup's order** (the moon, then About, then Privacy; the result screen's bar is unchanged); and **the Compare Files button is drawn solid blue before the files are chosen**, and **it is still a real disabled button** (the `disabled` attribute, so a click and an Enter do nothing and a screen reader hears that it is unavailable; IN-7; the words are 4.93:1 on its blue in the light scheme and 6.70:1 in the dark one). **The warning for a heavy job on a phone is gone**: it was in the shared language and nothing ever showed it, so it is removed from the shared language and from the SPEC's section 8, with a note. **The tests**: the badges' contrast, the button's solid look and its contrast, the headline's rule (`apps/web/src/styles.test.ts`); the button off until both files are chosen and the top bar's order (`apps/web/src/Home.test.tsx`); the message gone from the shared language and from the SPEC (`packages/engine/src/model/messages.test.ts`). **The new browser check** (`tools/browser-checks/home-shots.mjs`) measures the same in the built site and takes the four shots of the home screen: **41 checks in each of the three browsers**. **The three checks of Part F and Part G1 in all three browsers**: the keyboard walk **70 checks in each**, the names **32 checks in each**, the dark mode **126 checks in each** (and the light scheme too), and **every state of the SPEC's section 8 (30 states, all OK)** in Chromium. **No `expected.json` changed, no golden file changed, no policy changed, no build changed and no result screen was changed**; SPEC decision 204 holds it all, and the report is `review-shots/s11-g3.md`. **Part H is next.**

**State (2026-11-22: Part G1 is built: the forced-colours rings, the dark mode, the one Known limits
line, and the ROADMAP's "Later" list.)** Branch `claude/s11-g1` from master (`7655e15`). **The
exports after Part F** were run in Chromium on **every picture pair** (2404 checks), **every SVG
pair** (484) and **the scanned PDF pair** (456), all passed, and the run found **one real fault**:
**the symbol's badge in the PNG export could be bigger than a small box and hid the box's own
stroke** (Part F had brought it in). The badge is now never bigger than the box and never over its
stroke, and the HTML export's badge is a fraction of the picture and is written only when the box
can hold it. **The forced-colours mode's rings are fixed**: every focused control draws its ring with
an `outline` in the system's own `Highlight` colour, and the check **fails** when a control has no
ring (**3 checks, all passed**). Two faults of that check are fixed too (it measured the ring of the
wrong control, and it counted the controls inside a closed menu). **The keyboard walk: 70 checks in
each of the three browsers, all passed** (the walk now waits for the Export Report button to be on).
**The names and the colours: 32 checks in each of the three browsers, all passed, 0 violations.**
**The dark mode walk is new** (`tools/browser-checks/dark-mode.mjs`): **21 screens in each of the
two sizes** (the home screen with each Known limits heading open, the About and Privacy sections, a
document result in four views, the filters, the export menu, a picture result in all five tabs, the
SVG source view, a PDF's page views, a refusal and the progress line), **126 checks in Chromium, in
Firefox and in WebKit (not real Safari), all passed**, and the light colour scheme as well. It
measures **every text colour itself** (the colours blended through the alpha of the backgrounds, and
a text over a picture against the worst pixel of that picture) and it found **one real fault**: the
**Compare Files button in the dark mode had white words on the dark mode's blue (3.84:1)**; the
button now has a blue of its own (`--primary-solid`, 4.89:1 in the light scheme and 6.41:1 in the
dark one), and **no colour outside the site's own palette was used**. **The one Known limits line**
(the owner's review of Part C) is **one sentence** now: "Scanned pages are read one at a time, so
reading is slower than it would be on a server." **The ROADMAP's "Later" list** holds the two items
that are not in V1, each with its reason, and the iOS long-press callout and the nested phone scroll
are marked fixed. **No `expected.json` changed, no golden file changed, no policy changed and no
build changed**; `npm run eval` is **163 pairs, 0 missed changes, 0 false alarms**. SPEC decision
202 holds it all, and the report is `review-shots/s11-g1.md`. **Part G2 is next.**

**State (2026-11-22: Part F is built: the keyboard, the names a screen reader reads, and the
colours.)** Branch `claude/s11-f` from master (`65e2aa6`). **Four checks are new**, and two of them
take **`--browser chromium|firefox|webkit`** (chromium is the default), the way Part E's seven do:
**`tools/browser-checks/keyboard.mjs`** (the keyboard walk), **`tools/browser-checks/a11y.mjs`**
(**axe-core 4.14.1**, a **development dependency** and never part of the built site),
**`tools/browser-checks/box-symbols.mjs`** (the symbol in a picture's change boxes) and
**`tools/browser-checks/forced-colours.mjs`** (Chromium's high contrast mode; it only lists, Part G
fixes). **The keyboard walk** goes through the home screen, three result screens and the export
menu, on a desktop and a phone, with **Tab and Shift+Tab only**, and prints **every stop's role,
name and measured focus ring**: **70 checks in each of the three browsers, all passed**. **The names
check** finds **no violation at all** in the three browsers, on every screen, in the light colour
scheme and in the dark one, and **four real faults were found and fixed**: the **upload buttons'
names did not hold the words on the buttons** (the name now starts with them), **a change box had a
name but no role** (it has `role="img"` now), **seven colours were under the 4.5:1 contrast rule**
(the type's colour stays for the borders and the marks, and a darker colour of the same hue is used
for text on the tint), and **WebKit paints no box-shadow on a form control with the browser's own
look**, so the **Ignore switches, the content checkboxes and the sensitivity slider had no focus
ring there at all** (they draw it with an outline now). **The live regions** are all listed, with
what each announces and when; **two fired too often and both are fixed**: the **search's status
line** fired on **every keypress** (the line on the screen is at once, and a live region beside it
says the count once the typing has stopped) and the **PDF's picture progress** fired on **every
tick** (the live region moves in steps of about a tenth of the work). **Every change box in a
picture now carries its symbol** ("+", "−", "~", the ones the summary counts use), **drawn inside
the box**, at most 14 screen pixels and never bigger than the box, with the contrast measured
(6.3:1, 7.1:1 and 6.1:1 in the light colour scheme, 7.9:1, 5.5:1 and 8.5:1 in the dark one), and
the **PNG and HTML exports carry the same symbol**, so the exports still match the screen. **The
forced-colours mode** is listed, not fixed: **every control of the site loses its focus ring**
there, because the rings are drawn with `box-shadow`; **Part G fixes them**. **The owner's NVDA
test is written down** (`docs/NVDA_TEST.md`): how to install **NVDA** (free, from nvaccess.org),
how to start and stop it, and what to listen for on the home screen, a result screen, the change
list, the filters, the export menu, a scanned PDF (the "Unsure" marks) and the progress line, each
with "what you should hear" and a **box to tick**. **Nothing in it is tested by the developers.**
**No `expected.json` changed, no golden file changed, no policy changed and no build changed**;
`npm run eval` is **163 pairs, 0 missed changes, 0 false alarms**. SPEC decision 201 holds it all,
and the report is `review-shots/s11-f.md`. **Part G is next.**

**State (2026-11-21: Part E is built: the browsers (Firefox and WebKit (not real Safari)) and the
phone fixes.)** Branch `claude/s11-e` from master (`2a1fc18`). **Seven browser checks take
`--browser chromium|firefox|webkit`** (chromium is the default), the way `ocr-spike.mjs` already
took one: `walk.mjs`, `exports.mjs`, `switches.mjs`, `svg-site.mjs`, `ocr-site.mjs`,
`picture-drag.mjs` and `slider-focus.mjs`. **Every difference is written down** in
`review-shots/s11-e.md`, line for line. **The two real bugs are fixed**: in **WebKit** a drag in a
picture pane started a text selection that ran on into the text outside the pane (393 characters
selected in the measured case), so **the default of the pointer down is prevented** in the pane and
the pane is focused by hand; and with an **SVG result** the **Export Report button was briefly on
while the picture on screen was still the old drawing**, so the picture on screen and the draw it
was made from are now **kept together** and the export stays off until the new drawings are ready.
Chromium and Firefox are unchanged by the first fix and all three are checked again. **Two differences are the tools' or the browser's doing, not the site's**, and both
are written down as such: **Playwright's own screenshot helper** inserts an inline `<style>`
element and **WebKit** reports it against the site's policy while Chromium and Firefox do not (the
site's own page has no violation and no console error before any screenshot), and **Firefox asks
every page for a favicon**, which the **HTML export's own strict policy** blocks (the exported
file itself makes no request; opened from the disk there is no request and no error at all). **The
two phone fixes are in**: `-webkit-touch-callout: none` on the picture panes and on the pictures
in them (**not tested on a real iPhone**: the owner has none, and no Mac, so no real Safari and no
real iPhone is ever run), and **a phone's result page has ONE scroll** (the change list is part of
the page under 1024 px, as it already was for a picture result; the desktop keeps its own scroll
box), with a **check line** in `walk.mjs` ("the page has one scroll, not a scroll box inside it")
that runs on the phone of every pair in all three browsers. **The owner's phone test is written
down** (`docs/PHONE_TEST.md`): which page to open (the built site on the owner's own computer over
the same Wi-Fi, with the exact command, **or Part H's preview link**), which files to use (each
named, and how to build the two made on demand), what to tap, what to time with a stopwatch (the
12 MP photo pair, the 1 MB Markdown file which **must read well under 60 s**, the scanned PDF page
and the export), **each item twice on each phone**, and a blank table for each phone. **Nothing is
measured on the phones by the developers.** One step of `switches.mjs` was repaired (its own
screenshot raced the Cancel button in Firefox; the site is right and a real click cancels in all
three browsers). **No `expected.json` changed, no golden file changed, no policy changed, no build
changed and no result screen changed**; `npm run eval` is **163 pairs, 0 missed changes, 0 false
alarms**. SPEC decision 200 holds it all, and the report is `review-shots/s11-e.md`. **Part F is
next.**

**State (2026-11-21: Part C is built: the About section and the Privacy section.)** Branch
`claude/s11-c` from master (`4bf9e5d`). The **Privacy section exists** (`#privacy`): the top bar's
Privacy link went nowhere before this part, and now it goes to a section that is there. It says
the promise in plain words, shows **`MESSAGES.howToCheckYourself` word for word** (its first
showing on screen), lists the **four tools the site loads from its own site** with **nine licence
links**, and says **one line about the internet**: "DiffDoc needs the internet to load its tools,
and your files are still never sent anywhere." **There is no promise about working offline**
(there is no offline cache in V1). **Every licence link opens a real file on the built site** (all
nine answer 200 with their content), and every link opens in a new tab, so the chosen files are
not lost. The **About section** (`#about`) says **what DiffDoc does** (an old file, a new file,
Compare Files, exactly what changed), **the eight formats**, **what it costs** (nothing, no
account) and then the **Known limits**, **drawn from `MESSAGES.knownLimitGroups`** and not
copied: 22 lines in the 4 groups of Part B, every line in exactly one place on the page and none
written twice. **The one developer sentence is gone**: the Scanned pages line now says "Only one
scanned page is read at a time." where it said "the page workers take turns with it"; **every
other Known limits line stays as it is**. The **About** section is 501 px on a desktop of 1400 px
and 582 px on a phone of 390 px (closed), and the **Privacy** section is 745 px and 989 px. The
screenshots are in `review-shots/s11-c/`. **`npm run eval`: 163 pairs, 0 missed changes, 0 false
alarms**; the privacy check: **130 checks, all passed**; the security header check: **35 checks,
0 failed**. **No `expected.json` changed, no result screen changed, and no served file changed.**
SPEC decision 199 holds it all, and the report is `review-shots/s11-c.md`. **Part E is next.**)

**State (2026-11-21: Part B is built: the Known limits grouped, the one limits line, and the 120
megapixel message.)** Branch `claude/s11-b` from master (`33f0603`). The **Known limits are four groups** under
four short headings, each one a native `<details>`/`<summary>`, **closed by default** (**Scanned
pages** 15 lines, **Pictures** 3, **Files and sizes** 3, **Word** 1): the shape is in the shared
language (`MESSAGES.knownLimitGroups` is a list of `{ heading, lines }` and `MESSAGES.knownLimits`
is derived from it), so the tests that say "no line is written twice" and "every number comes from
`LIMITS`" keep running unchanged (**22 lines**, every line in exactly one group, and the test
raises every limit and says the lines change with them). The **one limits line** is the owner's,
word for word ("... any file up to 50 MB, a PDF or Word file up to 300 pages, a picture up to 50
megapixels, a plain text file up to 10 MB and an SVG file up to 10 MB. Markdown files are compared
up to 1 MB."), and the separate Markdown line is gone. The **closed section is 239 px** on a
desktop of 1400 px and **239 px** on a phone of 390 px (it was 1,417 px and 2,151 px); with
**Scanned pages** open it is 753 px and 1,242 px. **The 120 megapixel message is in
the site**: a picture over the ceiling is refused with the owner's approved message ("This
picture is X megapixels. DiffDoc opens pictures up to 120 megapixels.") and not with the unsafe
message; a damaged picture keeps the damaged message and a hostile one the unsafe message. **The
owner pre-approved (2026-11-21) changing the message of the three answer-key pairs that expected
the unsafe message** (`unsafe-08-pixel-bomb`, `unsafe-29-jpg-pixel-bomb`,
`unsafe-32-webp-pixel-bomb`) **and only the message in them**, and the generator
(`tools/answer-key/generate.py`) writes the same message. **No other `expected.json` changed, and
the 163 scored pairs are at 0 / 0.** SPEC decision 198 holds it all, and the report is `review-shots/s11-b.md`.)

**State (2026-11-21: Part D is built: the checks that failed (the scope changed by the owner), and
the owner's answers of the same day are in it.** Branch `claude/s11-d` from master (`0bcd084`). The
**exports check did not come back** (0 hung in 20 runs, Part A), so Part D is **the four checks of
the baseline that failed**. **The report is corrected**: the forced-collection readings were 157,
166, 155, 159, 164 and 171 MB, so **three of the six were over the bound**, not none (decision 197
(f)). **The three stale tab expectations** (`filters.mjs`, `word-pictures.mjs`, `word-layout.mjs`)
are brought up to date with decision 176 (a) and the three checks run whole: **194 ok and 0
failed**, **16 ok and 0 failed**, **31 ok and 0 failed**. **VIEW-14 and the tab lines of decisions
121 and 148 are brought up to date** with decision 176 (a), with the note "(updated 2026-11-21 to
match decision 176 (a))" (the owner's approval). **The search check's crash is the check's own
doing, and the owner approved fixing the check**: the site is right (the check closed the group it
wanted to click in), **only that step changed**, and the check runs whole with **192 ok and 0
failed**; the screenshot and the readings are in `review-shots/s11-d.md` section 3. **The
after-Cancel reading is judged at 30 s** against **the same bound** (the owner's decision of
2026-11-21), the check takes that reading too, and **three runs gave nine readings of 120 to
122 MB against bounds of 161 to 162 MB** (75 ok and 0 failed each). The **release checklist**
says the hour of the exports check, the `PLAYWRIGHT` of the stress suite's browser mode and the
30 s judgement. **No `expected.json` changed, no line of the site's code changed, and the 163
scored pairs are at 0 / 0.** SPEC decision 197 holds it all, and the report is
`review-shots/s11-d.md`. **Part B is next.**)

**State (2026-11-21: Part A is built: the baseline and the release checklist.** Branch
`claude/s11-a` from master (`358aa95`). The **release checklist** (`docs/RELEASE_CHECKLIST.md`)
exists and **every line of it has been run once**, with the load written next to every number;
the **release check** (`scripts/check-release.mjs`) **fails** when the report's font, the reading
model or either licence is missing, and says so with the four paths it looked for; the **hang
rate of the exports check on `md-03-bold-added` is 0 hung in 20 runs** (10 on master, 10 on the
branch), for Part D's brief. **No `expected.json` changed, no line of the site's code changed,
and the 163 scored pairs are at 0 / 0.** **Four checks of the baseline failed and are written
down in `review-shots/s11-a.md` (FOR THE OWNER):** `filters.mjs`, `word-pictures.mjs` and
`word-layout.mjs` expect the tabs of Stage 8 Part E and the site shows the Text View tab as
well; `text-view-search.mjs` crashed with a `TimeoutError` at its line 145; and the
**after-Cancel memory reading** was over the bound in three of the six readings (the check was run
twice, the owner's rule), 184 to 189 MB against 161 to 162 MB, and 155 to 171 MB with the forced
collection (166, 164 and 171 MB in the three readings that were over the bound). **No bound was
raised, no check was skipped, and nothing was fixed in this part.** SPEC decision 196 holds it
all, and the report is `review-shots/s11-a.md`. **Part B is next.**)

**State (2026-11-20: the plan is written, and the owner has answered it. No part is built.** Branch
`claude/s11-plan` from master (`62a9264`). **PLAN ONLY: no code, no answer-key change.** **The
owner's answers to the nine questions of section 9 are in section 10, word for word, with their
date (2026-11-20)**, and the parts that answer touches have been changed by them. The parts are A
to I, one small part each, one session each: **A** the baseline and the release checklist, **B**
the Known limits, grouped, and the one limits line, **C** the About page and the Privacy page,
**D** the exports check that hangs, **E** the browsers and the phones, **F** the keyboard, the
screen reader and the colours, **G** the polish: the mockup, the dark mode and the known gaps,
**H** the preview link, the deploy and the check on every change in CI, **I** the launch. Nothing
of Stage 10 is rebuilt; Stage 10 is done (SPEC decision 195) and the **163 scored pairs are at
0 / 0**.

**What the owner's answers of 2026-11-20 change (the short version; section 10 has them word for
word):** the host is **Netlify** (the owner makes the account himself, and **no password, token
or key is ever pasted into a chat**); the CI runs `npm run check` on every push and pull request
and the browser checks and the stress suite nightly, and the **deploy build fails** when the
report's font or the reading model is missing; the beta is **private**; the screen reader is
**NVDA on the owner's Windows PC** (there is no Mac, so **no VoiceOver**), with a keyboard-only
pass and a **symbol (+, -, ~) on the picture views' change boxes**; the phones are the owner's
**two Android phones** (a **Motorola Edge 50 Pro** and an older **Moto G60**, both timed), and
**Safari is only checked as WebKit**, which every report calls "**WebKit (not real Safari)**"; the
**120 megapixel refusal gets its own message**; the **4,000 px cap gets no Known limits line**
(the page view already says it); the crop wording and the warm colour grade are **not in V1** and
go into the ROADMAP's list of what comes after V1; the worst allowed Markdown file is **left**;
the Known limits are **four openable headings** with the **one limits line of section 7**
(**22 lines** in **4 groups**); and the part drafts the launch message and the owner approves the
words.

This plan follows `docs/ROADMAP.md` Stage 11 and the SPEC (PRV-1 to PRV-8, PERF-1 to PERF-5, UI-7,
the security policy of decision 140, and decisions 163, 164 and 180 to 195). Where it changes a
SPEC line, the owner decided it (section 10); **no SPEC decision is written by this plan.** The
SPEC lines that have to be reworded are in section 12, with their exact wording, for the owner's
approval before they are written.

---

## 1. What already exists

Checked in the code on 2026-11-20. None of it is rebuilt; Stage 11 proves it, polishes it and puts
it online.

| Stage 11 item | What exists | Where |
| --- | --- | --- |
| The privacy promise | The request check watches every request of a comparison and of all four exports, for one pair of every format, and the cold offline proof runs with the network off right after the first page load | `tools/browser-checks/privacy.mjs`, decision 186 |
| The visible message | "Processed on your device" under the Export Report button, on every result | `apps/web/src/Result.tsx`, decision 180 (g) |
| The "How to check this yourself" text | `MESSAGES.howToCheckYourself`, final, **shown nowhere yet** | `packages/engine/src/model/messages.ts:342`, decision 195 (h) 2 |
| The About section | The home page's `#about` section, headed "Known limits", with the 23 lines of `MESSAGES.knownLimits` | `apps/web/src/Home.tsx:415-420` |
| The Privacy link | A link to `#privacy` in the top bar, and **no `#privacy` section anywhere**: the link goes nowhere | `apps/web/src/App.tsx:102` |
| The known limits | 23 lines, one short line each, no line written twice, every number read from `LIMITS` | `packages/engine/src/model/messages.ts:354-391`, decision 195 (d) |
| The limits | One file: `LIMITS` (any file 50 MB, PDF and Word 300 pages, scans 50 pages, a picture 50 MP and refused over 120 MP, text 10 MB, Markdown 1 MB and a reading of 60 s, SVG 10 MB and 100,000 elements, the phone warning at 100 pages or 25 MP, the XML and Markdown depth 256) | `packages/engine/src/model/limits.ts` |
| The safety suite | **40 hostile pairs** (`unsafe-01` to `unsafe-40`), all of them scored, **41 pairs** in the browser safety check (the 40 and `pdf-28`), and the hand-run stress suite (168 fixed cases, a seed printed with every run) | `tools/browser-checks/safety.mjs`, `tools/stress/run.mjs`, decisions 187 to 189 |
| The after-Cancel memory | The check reads the renderer's memory before the read, at the peak, 3 s and 15 s after a Cancel, with the garbage collection forced and without it, against the bound `base + max(60, 0.2 x (peak - base))` | `tools/browser-checks/pdf-pages.mjs`, decision 192 |
| The exports | The JSON export, the HTML export, the PNG export and the PDF report, all from one export model | `apps/web/src/export/`, decisions 180 to 185 |
| The exports check | One pair of each format through the real site, on a desktop and a phone, in light and dark: **7,046 checks in Part F1, all passed** | `tools/browser-checks/exports.mjs`, `review-shots/s10-f1.md` |
| The report's font | Fetched on demand with a SHA-256 check, served from our own origin with its OFL licence beside it; **not in the repository** | `scripts/fetch-pdf-font.mjs`, `apps/web/vite.config.ts` |
| The reading model | Fetched on demand with a SHA-256 check into the build, served from our own origin with its licence beside it; **not in the repository** | `scripts/fetch-ocr-model.mjs` |
| The security header | One text: a meta tag and an HTTP header, a test that fails if they differ, and a browser check that proves the worker is covered | `apps/web/csp.ts`, `apps/web/public/_headers`, `scripts/csp-header.test.mjs`, `tools/browser-checks/csp-header.mjs`, decision 140 |
| The dark mode | A toggle in the top bar, kept in `localStorage`, and every browser check runs its pair in dark as well | `apps/web/src/App.tsx:11-20` |
| The keyboard | The Keys hint, N and P and `/`, a real checkbox for every switch, and a focus ring | `apps/web/src/Result.tsx`, `review-shots/s8g.md` |
| The GitHub remote | `origin` is `github.com/riuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu/diffdoc`. There is **no CI workflow** and no preview link today | `.git/config`, ROADMAP Stage 2 line 137 |
| The host | **Not used yet.** The owner's answer of 2026-11-20: **Netlify**, whose `_headers` format the site already has; the account is the owner's to create (section 10 item 1) | `apps/web/public/_headers`, section 10 |
| The pre-commit hook | `npm run check` (the typecheck, the engine and web tests, and the answer key) on every commit; it has never been bypassed | `.githooks/pre-commit` |

---

## 2. Scope

### 2.1 The ROADMAP's Stage 11, item by item

| # | The ROADMAP's item | Where it comes from | The part |
| --- | --- | --- | --- |
| 11.1 | Run the full answer key and measure accuracy: missed changes and false alarms | ROADMAP Stage 11 (Testing) | A |
| 11.2 | Try every major browser and phone | ROADMAP Stage 11 (Testing) | E |
| 11.3 | Check it works with a keyboard and a screen reader | ROADMAP Stage 11 (Testing) | F |
| 11.4 | Show changes with a symbol as well as colour, for colour-blind users | ROADMAP Stage 11 (Testing) | F |
| 11.5 | Match the mockup | ROADMAP Stage 11 (Polish) | G |
| 11.6 | Finish dark mode | ROADMAP Stage 11 (Polish) | G |
| 11.7 | Add friendly loading, empty and error screens | ROADMAP Stage 11 (Polish) | G |
| 11.8 | Add About and Privacy pages | ROADMAP Stage 11 (Polish) | C |
| 11.9 | Put it online and run a beta with real users | ROADMAP Stage 11 (Launch) | I |
| 11.10 | Collect feedback, then open it to everyone | ROADMAP Stage 11 (Launch) | I |
| 11.11 | Lead the launch message with the privacy promise and the all-in-one angle | ROADMAP Stage 11 (Launch) | I |
| 11.12 | Every change gets a preview link and is checked in CI | ROADMAP Stage 11 (Preview link, deploy and CI), Stage 2 line 137 | H |
| 11.13 | The host must send the Content-Security-Policy as an HTTP header on every response; a host that cannot is not allowed | ROADMAP Stage 11 (the security header), decision 140 | H |
| 11.14 | The About page lists what DiffDoc does not compare yet | ROADMAP Stage 11 (About page) | C (with B) |
| 11.15 | The known issues of the pictures: 1 to 2 stray tiles at some fractional ratios; the iOS long-press callout; the nested scroll on a phone | ROADMAP Stage 11 (Known issues, pictures) | G |
| 11.16 | A crop shows only "Dimensions changed"; a warm colour grade under the cut-off shows "No differences found." | ROADMAP Stage 11 (Wording, pictures) | G (B for the wording) |
| 11.17 | The forced-colours mode's focus rings | ROADMAP Stage 11 (Known issue, forced-colours mode) | G (F for the keyboard) |
| 11.18 | Firefox, Safari and real phone touch for the five picture views | ROADMAP Stage 11 (Known gap, browsers and touch) | E |

**One note on the ROADMAP's own words.** Its item 11.18 says "Firefox, Safari and real phone
touch". The owner has **no Mac and no iPhone** (section 10 item 5), so **Safari is checked only
through Playwright's WebKit**, and **every report calls it "WebKit (not real Safari)"**. The
phones are the owner's two **Android** phones. Nothing else in the ROADMAP's Stage 11 needs a
browser or a phone that the owner does not have.

### 2.2 Everything Stage 10 handed over (SPEC decision 195 (h))

| # | What was handed over | The part |
| --- | --- | --- |
| 1 | **The phone stopwatch test**: on the owner's own Android phone, with a stopwatch, each timed twice and both figures written down: a **12 MP photo pair** (against the target of 3 s on the development machine), a **switch re-compare on a long document** (a 300-page Word file, against the target of under 10 s), a **1 MB Markdown file** (**well under 60 s**, the reading limit of decision 188) and **the reading of a scan**. The phone's browser and version are written down with the figures. **The owner's answer of 2026-11-20: two Android phones** (a **Motorola Edge 50 Pro**, the main one, and an older **Moto G60**, the slow one, **timed too**); each item is timed **twice on each phone**, and both phones' figures, browsers and versions are written down | E (the sheet in section 2.3, the figures in the report) |
| 2 | **The "How to check this yourself" text** (`MESSAGES.howToCheckYourself`): final and shown nowhere yet. Stage 11 builds the **Privacy page** that shows it. It makes no promise about working offline (there is no offline cache in V1) | C |
| 3 | **`node scripts/fetch-pdf-font.mjs`** in the launch steps: the report's Noto Sans font is not in the repository, so a release needs it fetched (with its SHA-256 check) and its licence served beside it | A (the checklist), H (the release build), I (the launch) |
| 4 | **The stress suite before a release**: `node tools/stress/run.mjs --mode node` and `--mode browser` (the seed is printed with every run). It is **not** part of `npm run check`, so it is a line of the release checklist | A (the checklist) |
| 5 | **The after-Cancel memory reading** (`tools/browser-checks/pdf-pages.mjs`): the owner accepted it as the browser's own memory (decision 192 (f')), and **if it fails once, it is run again**. The bound is never raised and the check is never skipped | A (the checklist and the baseline) |

**A finding of this plan, for the checklist (Part A).** The release needs **two** fetched files, not
one. The ROADMAP names `node scripts/fetch-pdf-font.mjs`; the **reading model** is needed as well
(`node scripts/fetch-ocr-model.mjs`, about 11 MB). **The build only warns** when either is
missing (`apps/web/vite.config.ts`: "The OCR model is missing: run node scripts/fetch-ocr-model.mjs
before the build"), and `scripts/check-build.mjs` does **not** check for either. So a release built
without them ships a site whose **reading of scanned pages and whose PDF report do not work**, and
nothing says so at build time. **The owner's answer of 2026-11-20 (section 10 item 2): the release
step fetches both, and the check `scripts/check-release.mjs` FAILS (not warns) when the font, the
model or either licence is missing, so a site without them is never deployed.** A developer's
**local** build may still only warn, so a developer who has not fetched the files is not blocked.

### 2.3 The owner's phone test, as a sheet

The sheet is prepared in Part E and run by the owner, by hand, with a stopwatch, on **his own two
Android phones**: the **Motorola Edge 50 Pro** (the main phone) and the older **Moto G60** (the
slow phone, **timed too**). The figures go into Part E's report. **Each phone's browser and its
version are written down with its figures**, and the phone figures are never promised on the site
before they are measured (decision 191 (k)). **Every item is timed twice on each phone**, so the
warm-up is not read as the time and the slow phone's figures are there beside the fast one's.

| What | How | The target to compare against |
| --- | --- | --- |
| A 12 MP photo pair | Drop both files in, time from the drop to the result | 3 s on the development machine (the ROADMAP's Stage 10 target); **measured on the site: about 4 to 5 s** (decision 191 (k)) |
| A switch re-compare on a long document | Compare a 300-page Word file, then turn one Ignore switch on and time from the click to the new result | under 10 s on the development machine (Part D's target); **measured: 7.6 s with one switch, 11.4 s with the three text switches** (decision 190 (c)) |
| **A 1 MB Markdown file** | Drop it in against a small Markdown file, time from the drop to the result | **well under 60 s**, the reading limit of decision 188. On the development machine the reading takes about 9 s (9,220 ms measured on the built site, decision 188 (f)). The file is `answer-key/pairs/md-08-one-mb/old.md`, built by `scripts/build-hostile-files.mjs` |
| **The reading of a scan** | Drop a scanned PDF pair in, time from the drop to the result, and time the reading itself (the line "Reading pages: N of M") | **PROPOSED:** no target is in any file for the phone; the reading engine's own measured time is **13.5 s a page** (`SECONDS_PER_SCANNED_PAGE`, `messages.ts:402`), the dense case, so the site's own line ("Reading 2 scanned pages may take about 1 minute.") is the reference |
| The same pair again | A second run of each, so the first run's warm-up is not read as the time | The faster of the two runs, with both written down |

**The sheet's table is the same for both phones**: the Edge 50 Pro's figures are the ones the
owner reads first, and the Moto G60's are the ones that show what a slow phone does. **Neither
phone's figures are a promise on the site.**

### 2.4 Not in Stage 11

- **The optional server helper** (locked decision 7): not built in V1 (plan decision 2 of Stage 10).
  Its three cases (the exact Word page layout, files above the limits, heavy OCR on a slow phone)
  stay as Known limits.
- **The engine's accuracy misses** of G2, G3 and decision 124: they stay as Known limits, and each
  is said plainly on the site (decision 195 (d)).
- **The speed targets** of Stage 10: accepted as measured by the owner on 2026-11-19 (decisions 190
  (c) and 191 (k)). The phone test **checks** the picture times again; it does not try to make them
  faster.
- **The picture times below the slider's floor of 0.05**: how far below the floor the slider should
  go is in no file, so it is the owner's decision (decision 191 (h)); Stage 11 does not change it.
- **The answer key's pairs**: Stage 11 rebuilds none of them and changes no `expected.json`. If a
  fix in a part changes a result, **the part stops and tells the owner** which pair and why (the
  same rule as Stage 10, decision 7).

---

## 3. Risks

- **A release checklist that is a list of wishes.** A command on a list that nobody has run is a
  wish. Part A runs **every** line of the checklist and writes the result next to it, so the list
  holds only commands that have run and said what they said. A command that fails is written down
  as it failed.
- **A check that passes because it was skipped.** The answer key's slow pairs (`md-06`, `md-07`)
  are **not** in `npm run eval`; they are in `npm run eval:slow`, and the browser safety check does
  **not** cover them (decision 189 (e)). The stress suite is not part of `npm run check` at all. A
  release that runs only `npm run check` has proved much less than it looks. The checklist names
  each of them.
- **A flaky check that hides a real fault.** The exports check hangs on `md-03-bold-added` on some
  runs and passes on others (Part F1: 7,046 checks, all passed; Part F2: the MD pair hangs). A
  check that hangs on some runs is a broken check **and** a possible fault in the site; it is not
  "just flaky" and it is not papered over. Part D finds the cause. **The check is never weakened
  and no wait is raised.**
- **The after-Cancel memory reading that fails once.** The reading varies (152, 148 and 162 MB
  against the 161 to 162 MB bound, and 175 MB on one run of an earlier series, `review-shots/s10-e2.md`
  section 9 item 3). The owner's rule is exact: **if it fails once, it is run again**; the bound is
  never raised and the check is never skipped.
- **A privacy page that promises more than the proof.** The proof covers the formats and the
  exports the check runs (decision 186, `review-shots/s10-b.md`); a format or an export that is not
  in the check is not proved by it. The Privacy page says what is true: every request goes to
  DiffDoc's own site, only to load its tools; none of them sends your file; **there is no offline
  cache in V1**, so the tools must be fetched once and the browser keeps them.
- **A phone that is slower than the development machine.** Every number in the files was measured
  in Chromium on the development machine, and the machine's own speed changes by a factor of two
  between sessions (decision 191 (e), `review-shots/s10-d2.md` section 7 item 5). The phone
  figures are written down as they are, with the phone and the browser named, and are never
  compared to a number from another session.
- **A Known limits section that grows while it is being shortened.** The 23 lines are the ones the
  owner named (decision 195 (d)), 14 of them about scanned pages. A grouping changes how the
  section is **drawn**, not which lines are in it: **no line is lost and none is written twice**.
  Every number still comes from `LIMITS` (locked decision 5), so raising a limit changes the line
  with it.
- **A deploy that breaks the security header.** The policy must reach the **comparison worker**, so
  a meta tag alone is not enough (decision 140): the host must send the header on every response.
  **A host that cannot is not allowed.** Part H proves the header on the live site, not only in
  the preview.
- **A launch with a broken feature that nobody looked at.** The PDF report and the reading of
  scanned pages are the two features that depend on a fetched file (§2.2). The launch checks both
  **on the deployed site**, with a real pair, and not only in the build. **The owner's answer of
  2026-11-20 (section 10 item 2): the deploy build FAILS** when the font, the model or a licence
  is missing, so a site without them is never deployed at all.
- **A secret in a chat.** The deploy needs an account and a connection to the repository, and maybe
  a key. **The owner's rule (section 10 item 1): the owner makes the account and puts any key into
  GitHub's Secrets himself, and no password, token or key is ever pasted into a chat, a report, a
  document or a commit.** Part H writes the owner's steps down and asks for nothing.

---

## 4. The parts

Rules for every part (as in Stages 8, 9 and 10): each part is its own branch from the last
accepted one, its own commits through the pre-commit hook, its own report in `review-shots/`. It
runs `npm run check` and the browser checks for what it touched, runs the sync command, and stops.
**No part starts the next.** **No existing `expected.json` changes**; if a part's fix would change
one, the part stops and tells the owner which pair and why. A part that cannot meet its done-when
stops and tells the owner rather than lowering a bound or weakening a check. **Model for each
part:** chosen by the owner when the part starts.

### Part A: the baseline and the release checklist

**Goal:** one list of what a release needs, with every line of it already run once and its result
written down, and a measured picture of the site today.

- **The checklist** (`docs/RELEASE_CHECKLIST.md`, new): every command a release needs, in the order
  it needs them, with what each one must say. The list is built from the commands that exist today
  and nothing is invented:
  - `npm run check` (the typecheck, the engine and web tests, the answer key);
  - `npm run eval:slow` (**the slow pairs**: `md-06`, `md-07` and `img-22`);
  - `node scripts/fetch-pdf-font.mjs` and `node scripts/fetch-ocr-model.mjs` (**both**, §2.2);
  - `npm run build` and the release check for the four fetched files (§2.2);
  - the browser checks: `safety.mjs`, `privacy.mjs`, `exports.mjs`, `svg-site.mjs`,
    `ocr-site.mjs`, `walk.mjs`, `filters.mjs`, `text-view-search.mjs`, `switches.mjs`,
    `page-views.mjs`, `word-pictures.mjs`, `word-layout.mjs`, `picture-drag.mjs`,
    `slider-focus.mjs`, `csp-header.mjs`, `markdown-limit.mjs`, `svg-drawing.mjs`,
    `decoders.mjs`;
  - the **stress suite**: `node tools/stress/run.mjs --mode node` and `--mode browser` (the seed is
    printed with every run);
  - the **after-Cancel memory reading**: `node tools/browser-checks/pdf-pages.mjs` (**judged at
    30 s after the Cancel, the owner's decision of 2026-11-21**; **if it fails once, it is run
    again**; the bound is never raised and the check is never skipped);
  - the owner's phone test (section 2.3).
- **The baseline**: every command is run once, on an idle machine, with the **load written next to
  every number** (the lesson of Stage 10, decision 191 (e)), and the result is written in the
  table: the command, the time, the result, and what it says. The answer key's figures (**163
  pairs, 0 missed changes, 0 false alarms**) are in it.
- **The exports check on `md-03-bold-added`**: the pair is run **ten times** on master and ten times
  on the branch, so the hang's rate is a number and not a story (**PROPOSED:** ten runs each, the
  load written down; the number is the owner's to change). The rate goes into Part D's brief.
- **The release check for the fetched files** (§2.2): a small check, `scripts/check-release.mjs`, that
  says the built site has the report's font, the reading model and both licences beside them. **The
  owner's answer of 2026-11-20 (section 10 item 2): the check FAILS, it does not warn**, when
  `dist/tesseract/eng.traineddata.gz`, `dist/tesseract/LICENSE.tessdata`,
  `dist/fonts/NotoSans-Regular.ttf` or `dist/fonts/OFL-NotoSans.txt` is missing (the licences
  beside the files they cover, as decisions 159 and 183 require). **A developer's local build may
  still only warn**, so the check is run by hand (and by the deploy build in Part H), not by
  `npm run check`.

**Files touched:** `docs/RELEASE_CHECKLIST.md` (new), `scripts/check-release.mjs` (new),
`tools/browser-checks/README.md` (the checklist is named there), the plan, the SPEC and the report.

**Done when:** the checklist exists and **every line of it has been run at least once**, with the
result written next to it; the answer key is at 0 / 0 and `npm run eval:slow` passes; the stress
suite runs in both modes with its seed; the after-Cancel memory reading is written down with the
forced collection's number and the unforced one, and if it failed once it was run again; the
exports check's hang rate on `md-03-bold-added` is a number; the release check **fails** when the
report's font, the reading model or either licence is missing, and says so with the four paths it
looked for.

### Part B: the Known limits, grouped, and the one limits line

**Goal:** the Known limits section is not a wall of text, and the limits are said in one clear line
that holds every number.

- **The grouping** (section 6): the lines are drawn under short headings the user can open. **The
  owner's answer of 2026-11-20 (section 10 item 8): Option A**, the four openable headings
  (**Scanned pages**, **Pictures**, **Files and sizes**, **Word**). **No line is lost and none is
  written twice**; every number still comes from `LIMITS`.
- **The shape in the shared language**: the lines live in the engine, so the grouping is a shape
  there too: `MESSAGES.knownLimitGroups` (a list of `{ heading, lines }`), and `knownLimits` is
  **derived** from it, so the test that says "no line is written twice" and the test that says
  "every number comes from `LIMITS`" keep running unchanged.
- **The one limits line** (section 7): the current line reads badly and puts "text up to 10 MB"
  next to the separate "Markdown files are compared up to 1 MB." line. **One** line holds every
  limit, every number comes from `LIMITS`, and the owner's sentence "Markdown files are compared
  up to 1 MB." is kept. **The owner's answer of 2026-11-20 (section 10 item 8): the proposal of
  section 7**, the two sentences, the owner's Markdown sentence kept.
- **The wording that is missing** (the owner's review of 2026-11-20 and the open items of Stage 10):
  - **a picture over 120 megapixels**: it is refused with the **unsafe** message
    ("This file couldn't be opened safely, so DiffDoc stopped.",
    `packages/engine/src/readers/raster/size.ts:21`), which blames the user's own photo. The SPEC
    says a message must be "Plain, specific, and never blaming the user" (section 8). **The owner's
    answer of 2026-11-20 (section 10 item 6): APPROVED**, in these words:
    > **This picture is X megapixels. DiffDoc opens pictures up to 120 megapixels.**
    **X is the picture's own size, read from the file, and 120 is `LIMITS.imageCeilingMegapixels`**
    (never typed). The refusal carries this message instead of the unsafe one.
  - **the 4,000 px cap**: `review-shots/s10-e2.md` section 9 item 2 says the cap's price "may be
    said in one line": the A0 pair's proof is a change of **about 2% of the page's width**, and a
    smaller one on a page that size may be missed at the cap. **The owner's answer of 2026-11-20
    (section 10 item 6): NOT added**, because **the page view already says it**: "This page was
    drawn smaller, so very small changes may not show." (`MESSAGES.pageDrawnSmaller`, decision 195
    (c)). The Known limits stay as they are, and the line is **not** written twice.
- **The count of the lines** is a number in the SPEC (decision 164's last sentence: "23 lines at
  this decision"), so it changes with the lines: **22 lines in 4 groups** (the Markdown line
  becomes the second sentence of the limits line). The new sentence is in section 12.

**Files touched:** `packages/engine/src/model/messages.ts` (the groups and the limits line),
`packages/engine/src/model/messages.test.ts` (the groups, the numbers, no line twice),
`apps/web/src/Home.tsx` (the drawing), `apps/web/src/Home.test.tsx`,
`packages/engine/src/readers/raster/size.ts` and its test (the 120 MP message),
`docs/SPEC.md`, `docs/ROADMAP.md`, `docs/STAGE11_PLAN.md`, `CLAUDE.md`.

**Done when:** the lines are on the page under the four openable headings, **every one of them
still there and none of them twice**, every number read from `LIMITS` (the test raises every limit
and says the lines change with them), the limits are said in **one** line that holds every limit
and keeps the owner's Markdown sentence, a picture over 120 megapixels is refused with **"This
picture is X megapixels. DiffDoc opens pictures up to 120 megapixels."** and not with the unsafe
message, and the phone shows the section in the chosen form with the height written down (today:
1,417 px on a desktop of 1400 px and 2,151 px on a phone of 390 px, `review-shots/s10-f2.md`
section 3.3).

### Part C: the About page and the Privacy page

**Built (2026-11-21): SPEC decision 199; the report is `review-shots/s11-c.md`.** The two
sections are sections of the home screen, as this part proposed. The Privacy section exists and
shows the "How to check this yourself" text word for word; the About section says what DiffDoc
does, the eight formats and what it costs, and holds the Known limits of Part B. The one
developer sentence is gone.

**Goal:** the site tells a user what DiffDoc is, what it does not do, and what happens to their
files, in plain words, on pages that exist.

- **The About page**: the ROADMAP sends the whole About rewrite here, and the current section
  carries a developer sentence ("the page workers take turns with it",
  `packages/engine/src/model/messages.ts:369`), which is not a thing a user can act on. The page
  says **what DiffDoc does**, **what it does not do yet** (the Known limits, grouped, from Part B)
  and **what it costs** (nothing: no account, no upload, no tracking).
- **The Privacy page**: it **does not exist** today: the top bar links to `#privacy`
  (`apps/web/src/App.tsx:102`) and there is no such section, so the link goes nowhere. The page
  carries:
  - the promise in plain words (nothing is uploaded; the comparison happens on your own device);
  - **"How to check this yourself"** (`MESSAGES.howToCheckYourself`, final, decision 195 (h) 2):
    > **How to check this yourself.** Open your browser's Network tab (in the developer tools) and
    > compare two files. Every request goes to DiffDoc's own site, only to load its tools; none of
    > them sends your file.
  - what is fetched from our own site and what it is for (pdf.js and its worker module, the
    standard fonts, the wasm fallbacks, the reading engine and its English model, the report's
    font), each with its licence beside it in the served files (decisions 131, 159, 183);
  - **that there is no offline cache in V1**: the tools are fetched once and the browser keeps
    them; **the page must not promise that it works offline** (the owner's decision of 2026-11-17).
- **No result screen changes** (decision 164): the Known limits are information, never a change,
  never counted and never on a result screen.
- **The pages are ours to draw**: the mockup shows only the two screens (the home screen and the
  result screen), so the About and Privacy pages follow **the site's own look** (the same cards,
  the same type, the same dark mode). **PROPOSED:** they are sections of the home screen, like the
  current `#about`, so there is no router and no new page to keep.

**Files touched:** `apps/web/src/Home.tsx` (the two sections), `apps/web/src/App.tsx` (the links),
`apps/web/src/Home.test.tsx`, the CSS, `packages/engine/src/model/messages.ts` (the words of the
pages), `docs/SPEC.md`, `docs/ROADMAP.md`, `docs/STAGE11_PLAN.md`, `CLAUDE.md`.

**Done when:** the About link and the Privacy link both go to a section that exists; the Privacy
page shows the "How to check this yourself" text **word for word** and makes no promise about
working offline; the About page says what DiffDoc does not compare yet (the grouped Known limits,
no line lost and none twice) and no developer sentence is left in the user's words; both pages are
readable in the dark mode and on a phone; no result screen changed.

### Part D: the checks that failed (the scope changed by the owner, 2026-11-21)

**Goal:** the four checks of the baseline that failed are either brought up to date with the SPEC
or written down, and the release checklist says what a release really needs.

**The scope changed (2026-11-21).** The part was **the exports check that hangs**. Part A measured
its hang rate on `md-03-bold-added`: **0 hung in 20 runs** (10 on master, 10 on the branch,
`review-shots/s11-a.md` section 4), so **the hang did not come back** and the part is **the four
checks of the baseline that failed** (decision 196 (d)) instead. The exports check is not touched
by this part.

- **What the part does:**
  1. **The report is corrected** (2026-11-21): `review-shots/s11-a.md` section 5.5 said that the
     readings with the forced collection were "155 to 159 MB with it, inside the bound in every
     run". **That was false**: the failing runs read 166, 164 and 171 MB **with** the forced
     collection. The sentence is corrected in the report, in SPEC decision 196 (d), in this plan's
     state line and in CLAUDE.md.
  2. **The three stale tab expectations** are brought up to date with **decision 176 (a)** (the
     tab row of a document result), and the decision is quoted in a comment next to each:
     `tools/browser-checks/filters.mjs` (the PDF of `pdf-33`), `tools/browser-checks/word-pictures.mjs`
     and `tools/browser-checks/word-layout.mjs` (the Word result). **Only the expected tab list
     changes**; every other line of the three checks stays. **VIEW-14 and the tab lines of
     decisions 121 and 148 are brought up to date** with decision 176 (a), with the note "(updated
     2026-11-21 to match decision 176 (a))"; nothing else in them changes (the owner's approval
     of 2026-11-21).
  3. **The search check's crash** (`tools/browser-checks/text-view-search.mjs`, line 145) is
     settled with the facts: a screenshot at that moment, and why the element is not visible. **If
     the site is wrong** (a user could not see or click that change), the site is fixed, a test is
     added and the check runs whole. **If the check is wrong**, **the check is not changed**: what
     the screen shows and why is written down, and the owner decides. **The owner's answer of
     2026-11-21: the site is right and the CHECK is fixed** — only the step at line 145 changes:
     the row's state is waited for with the check's own 30 s wait (no longer one is added), **an
     open row is not closed and a closed row is opened first**, no assertion is removed and the
     number of checks does not go down.
  4. **The after-Cancel reading** (`tools/browser-checks/pdf-pages.mjs`) is **judged at 30 s**
     (the owner's decision of 2026-11-21) against **the same bound**
     (`base + max(60, 0.2 x (peak - base))`, never raised): the check also takes a reading at 30 s
     after the Cancel with the forced collection, **the 3 s and 15 s readings are still printed**,
     and the reason is written in a comment (the renderer gives the memory back by itself at about
     30 s, decision 192). **The check is run three times and every cancel line is written down.**
     If a run is still over the bound at 30 s, **nothing more is changed** and it is written down.
  5. **The release checklist** (`docs/RELEASE_CHECKLIST.md`) says what a release needs: the
     after-Cancel reading is judged at 30 s and is run again if it fails once; **the exports check
     takes about an hour**; **the stress suite's browser mode needs `PLAYWRIGHT`**; and the search
     check is named as repaired.
- **The rules (the owner's):** **no assertion is removed**, **no wait is raised**, **no bound is
  raised**, **no check is skipped**, and **the number of checks a check runs does not go down**. A
  check's expectation may be brought up to date with the SPEC **only where the owner says so**.

**Files touched:** `tools/browser-checks/filters.mjs`, `tools/browser-checks/word-pictures.mjs`,
`tools/browser-checks/word-layout.mjs`, `tools/browser-checks/text-view-search.mjs` (the one step),
`tools/browser-checks/pdf-pages.mjs` (the 30 s reading), `docs/RELEASE_CHECKLIST.md`,
`docs/SPEC.md`, `docs/STAGE11_PLAN.md`, `CLAUDE.md`, the report and the baseline's report.

**Done when:** the three stale tab expectations match decision 176 (a) and the three checks run
whole with **0 failed**; the search check's crash is settled with a screenshot and the facts, and
either the site is fixed or **the check's one step is fixed** (the owner's answer of 2026-11-21)
so that the check runs whole with **192 ok and 0 failed**; the after-Cancel reading is judged at
30 s against the same bound, the check has run three times and every cancel line is written down;
the release checklist says the hour of the exports check, the `PLAYWRIGHT` of the stress suite's
browser mode and the 30 s judgement; **no `expected.json` changed and no line of the site's code
changed**.

### Part E: the browsers and the phones

**Built (2026-11-21): SPEC decision 200; the report is `review-shots/s11-e.md`.** The seven
browser checks take `--browser chromium|firefox|webkit`; every difference is written down in the
report, line for line. The two real bugs (WebKit's picture-pane drag selecting the text outside the
pane, and the export button being briefly on while an SVG's picture on screen was still the old
drawing) are fixed; the two phone fixes are in; the owner's phone test is written down
(`docs/PHONE_TEST.md`). The phone's stopwatch figures are the owner's and are not measured here.

**Goal:** the site is tried in Firefox and in WebKit, and on the owner's two Android phones, and
the phone times are measured by the owner with a stopwatch.

- **The browsers.** Every check so far ran in Chromium. The gaps the ROADMAP names: the PDF
  reader in the worker (Stage 10 item 8.9), the reading of the scanned pages, the SVG drawing (the
  browser's own fonts, decision 153 (a)), and the five picture views' touch. **PROPOSED:** the
  browser checks take a `--browser` option (`chromium`, `firefox`, `webkit`), the way
  `tools/browser-checks/ocr-spike.mjs` already takes one, and a **subset** of the checks runs in
  all three: the walk (`walk.mjs`), the exports (`exports.mjs`), the switches (`switches.mjs`),
  the SVG site (`svg-site.mjs`), the reading (`ocr-site.mjs`) and the picture views
  (`picture-drag.mjs`, `slider-focus.mjs`). The result of each run is written down, **including the
  differences**, and nothing is "fixed" for a browser that is not the one the owner uses.
  - **The owner's answer of 2026-11-20 (section 10 item 5): the owner has no Mac, so "Safari" is
    checked only through Playwright's WebKit, and every report calls it "WebKit (not real
    Safari)".** No line of any report, of the plan or of the site says "Safari" on its own.
- **The phones.** The owner's own **two Android phones**: the **Motorola Edge 50 Pro** (the main
  phone, where the stopwatch test is done) and the older **Moto G60** (the slow phone, **timed
  too**). The sheet is in section 2.3; each item is timed **twice on each phone**, and both
  phones' browsers and versions are written down with their figures. The touch gaps:
  - **the iOS long-press callout** on a picture pane (`-webkit-touch-callout`, ROADMAP Stage 11
    "Known issues, pictures"): **the owner's answer of 2026-11-20 (section 10 item 5): the fix is
    added** (`-webkit-touch-callout: none` on the picture panes), **and it is written down as "not
    tested on a real iPhone"**, because there is no iPhone and no Mac. The fix is the CSS the
    browsers use; it is in the diff and in the report, and no claim is made that it was seen on
    Apple's own browser.
  - **the nested scroll** on a phone (a TXT result has a scroll box inside the scrolling page): a
    check that a phone's result page has **one** scroll, not two.
- **The figures are written down as they are.** The phone's browser and its version are named with
  every figure, and the figures are never promised on the site before they are measured.

**Files touched:** `tools/browser-checks/*.mjs` (the `--browser` option and the phone checks),
`apps/web/src/` (the CSS of the touch gaps), the plan, the SPEC and the report.

**Done when:** the subset of the checks runs in Firefox and in **WebKit (not real Safari)**, and
every difference is written down under that name; the owner's phone test is done on **both**
Android phones, **each item timed twice on each**, with each phone's browser named; the five
picture views work with a finger (drag and pinch) on the phone; the iOS long-press fix is in the
code and written down as **not tested on a real iPhone**; the nested scroll is fixed or written
down as open.

### Part F: the keyboard, the screen reader and the colours

**Goal:** the whole site works with a keyboard alone and with a screen reader, and no change is
told by colour alone.

- **The keyboard.** Every control is reachable with Tab, in a sensible order, with a visible focus
  ring, and nothing traps the focus. The site already has the Keys hint, N and P and `/`, and
  every switch is a real checkbox (decision 172, Stage 8 Part G). The part walks the home screen
  and a result screen (a document, a picture and an SVG) with the keyboard alone and writes down
  every place where the focus is lost, is hidden or is not visible.
- **The screen reader.** The part reads the home screen, a result screen, the change list, the
  filters and the export menu with the owner's reader. **The owner's answer of 2026-11-20 (section
  10 item 4): the reader is NVDA (free) on the owner's own Windows PC.** The owner has **no Mac
  and no iPhone**, so **VoiceOver is not used and not mentioned** anywhere. What is checked: every
  control has a name, the summary is announced, the change list says what each change is, the
  progress and the "Unsure" markers are announced, and the live regions (the summary counts, the
  progress line, the hidden-changes line) do not interrupt what is being read.
- **The colours.** The rule of the project is that colour is never the only signal (CLAUDE.md, and
  the SPEC's section 2: "Red and green inside the document, yellow only in the counts"). The
  summary already names every count ("12 added", "4 removed", "2 modified") beside its dot, and
  the document view marks the old words with a **strike-through** and the new words with a
  **highlight**, which are shapes and not only colours. The part **proves** it and finds the
  places where it is not true. **The one place that is colour-only is the picture views' change
  boxes**: a change area in a picture is drawn with its colour and has no symbol inside it.
  **The owner's answer of 2026-11-20 (section 10 item 4): the boxes get a symbol** — the same
  "**+**" (added), "**-**" (removed) and "**~**" (modified) that the summary counts use — so a
  colour-blind user can read a picture result. The symbol is drawn in the box, in the box's own
  colour's contrast, and it never covers the picture's own detail more than the box already does.
- **The forced-colours mode.** The focus rings are drawn with `box-shadow`, which Windows
  forced-colours (high contrast) mode removes (ROADMAP Stage 11, "Known issue, forced-colours
  mode"). Part G fixes the rings; this part writes down every control that loses its ring.

**Files touched:** `apps/web/src/*.tsx` (the names, the roles, the live regions), the CSS (the
focus ring), `apps/web/src/*.test.tsx`, the plan, the SPEC and the report.

**Done when:** the whole site can be used with the keyboard alone, with nothing lost and nothing
hidden; **NVDA** names every control and reads the summary, the change list and the notices; **the
picture views' change boxes carry a symbol** ("+", "-", "~") and so no change is told by colour
alone; every control that loses its focus ring in the forced-colours mode is listed.

### Part G: the polish: the mockup, the dark mode and the known gaps

**Goal:** the site looks like the mockup, the dark mode is finished, and the known issues of the
ROADMAP's Stage 11 are either fixed or written down.

- **The mockup** (`docs/mockup.jpg`): the home screen and the result screen are already built to
  it (the format cards are cut to the eight formats, the tagline is changed, and the one
  "Export Report" button holds every export; SPEC section 12). The part compares the **built
  site** with the mockup, side by side, and writes down every difference. **PROPOSED:** the
  differences that are worth fixing are the ones the owner names; nothing is redesigned.
- **The dark mode**: the toggle is there and every browser check runs its pair in dark. The part
  walks every screen in the dark mode (the home screen, the result screen, the change list, the
  four views of a document, the five views of a picture, the SVG source view, the page views, the
  export menu, the About and Privacy sections) and writes down every place where a colour is too
  dark, too light or not a colour of ours.
- **The known gaps of the ROADMAP's Stage 11** (each one: fixed, or written down as open):
  - **1 to 2 stray tiles at some fractional ratios** between two pictures' sizes: **not traced**
    (ROADMAP Stage 11, "Known issues, pictures"). The part traces it if it can, in one session;
    if it cannot, it stays a Known limit.
  - **the iOS long-press callout** (Part E: the fix is added and written down as **not tested on a
    real iPhone**);
  - **the nested scroll on a phone** (Part E);
  - **a crop shows only "Dimensions changed"** (decision 92): a user who cut part of a picture away
    sees no word about the cut. **The owner's answer of 2026-11-20 (section 10 item 6): NOT in
    V1.** It is written down as open in **the ROADMAP's list of what comes after V1** (the
    ROADMAP's "Later" list), with the reason.
  - **a warm colour grade under the cut-off shows "No differences found."**: a user may expect
    "colours changed". **The owner's answer of 2026-11-20 (section 10 item 6): NOT in V1.** It is
    written down as open in **the ROADMAP's list of what comes after V1**, with the reason.
  - **the forced-colours mode's focus rings** (Part F).
- **The friendly loading, empty and error screens** (ROADMAP Stage 11, Polish): the site has the
  progress line, the cancel, the clear messages of the SPEC's section 8 and the "Nothing matches"
  and "No changes match the filters" lines. The part walks **every** state the SPEC's section 8
  names and writes down the screen it gives, so the launch knows what a user sees.

**Files touched:** `apps/web/src/*.tsx`, the CSS, `packages/engine/src/model/messages.ts` (the
words), the tests, `docs/ROADMAP.md` (the two items that come after V1), the plan, the SPEC and
the report.

**Done when:** the built site and the mockup are compared side by side and every difference is
either fixed or written down as a choice; every screen is walked in the dark mode and every
colour that is wrong is fixed; each of the ROADMAP's known gaps is fixed or written down as open
with the reason, and **the two items that are not in V1 are in the ROADMAP's list of what comes
after V1**; every state of the SPEC's section 8 has its screen written down.

### Part H: the preview link, the deploy and the check on every change in CI

**Goal:** every change is checked automatically and can be seen online, and the site is deployed
where the security header is really sent.

**The part is in two parts.** **H1 is everything that can be done from the repository** and it is
**built** (2026-11-22, SPEC decision 205, branch `claude/s11-h1`): the deploy configuration, the two
CI workflows, and the guide the owner follows himself. **H2 is the live checks**, and it needs the
site to be online, so it **starts only after the owner has connected Netlify** and sent the site's
address back (the guide's last step). **H1 does not wait for the owner and does not need him.**

#### Part H1: the repository's side (built, 2026-11-22)

- **The deploy configuration** (`netlify.toml`, new, at the root of the repository): the build
  command that does, in order, `npm ci --include=dev`, the two fetches, `npm run build` and
  **`node scripts/check-release.mjs`** (the gate: the deploy build **fails** when the font, the
  model or a licence is missing); the folder to publish (`apps/web/dist`); the pinned Node
  version. **The proof**: the exact command ran in a clean copy of the repository (a
  `git worktree`, removed afterwards) and ended with exit 0; it was then run again with the
  font's fetch made to fail in the temporary copy, and the build **ended with exit 1**, naming
  the missing file.
- **The check in CI** (`.github/workflows/check.yml` and `.github/workflows/nightly.yml`, new):
  `npm run check` on every push and every pull request, and the browser checks and the stress
  suite (Node mode) once a night. **No secret is needed by either.** **What GitHub's machine will
  see is proved** (2026-11-23): the **exact steps of `check.yml`** were run in a clean copy of the
  repository (a `git worktree`, removed afterwards), and the check **failed without the two
  fetches** (three tests that read a scanned page; the file they needed is the reading model,
  `answer-key/.cache/ocr/eng.traineddata.gz`), so **the two fetch steps were added to `check.yml`,
  before `npm run check`** (the nightly had them already); **the same run then passed** (843
  tests, 843 pass, 0 fail; the answer key at 0 / 0).
- **The guide for the owner** (`docs/NETLIFY_SETUP.md`, new): his own steps, in plain words, with
  what he will see on each screen. **It asks him for nothing but the site's address at the end.**
- **The release checklist** (`docs/RELEASE_CHECKLIST.md`) and **`tools/browser-checks/README.md`**
  say what the nightly run covers and what it does not, and why.

#### Part H2: the live checks (after the owner has connected Netlify)

- **The site's address comes back** from the owner (the guide's last step). **No password, no
  token and no key are ever asked for, sent or written down.**
- **The security header is proved on the live site**: the Content-Security-Policy is sent as an
  HTTP header on every response, because a meta tag alone does not reach the comparison worker
  (decision 140). **A host that cannot send the header is not allowed.** The check
  `tools/browser-checks/csp-header.mjs` is run against the live site, not only against
  `vite preview`.
- **The deployed site works**: a pair is compared there, all four exports are made there, and the
  reading of a scanned page works there.
- **The preview link** is confirmed: every change (or every pull request) gets a link where the
  change can be seen: **Netlify's deploy preview** for the branch.

#### The part as it was planned (the whole of it)

- **The host: Netlify** (the owner's answer of 2026-11-20, section 10 item 1). The site's
  `apps/web/public/_headers` is already in Netlify's format, and Netlify sends deploy previews,
  so the preview link of this part comes with it.
  - **The owner's own steps, which Part H writes down for him and does not do for him:**
    1. create the free Netlify account;
    2. connect the GitHub repository (`origin`, `github.com/riuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu/diffdoc`)
       to it;
    3. the **build command** and the **folder to publish** (the built site is `apps/web/dist`).
    The exact command and folder are in the checklist Part A writes, and they are the same two
    lines Netlify asks for.
  - **Never ask the owner to paste a password, a token or a key into any chat.** If a key is
    needed, the owner puts it into **GitHub's Secrets** himself (or into Netlify's own secret
    store), and nobody reads it, copies it or asks for it. Nothing of that kind is ever written
    into a report, a document or a commit either.
- **The check on every change in CI.** A GitHub Actions workflow on the remote that exists,
  running `npm run check` on **every push and every pull request**. **The owner's answer of
  2026-11-20 (section 10 item 2): option 1** — the **browser checks and the stress suite run on a
  nightly schedule**, not on every push, because they take about 20 minutes each (the stress
  suite's own figure) and the browser checks need Playwright's browser. The **answer key** runs on
  every change, as the hook runs it now.
- **The preview link.** Every change (or every pull request) gets a link where the change can be
  seen: **Netlify's deploy preview** for the branch.
- **The deploy.** The site is deployed to the host, and **the security header is proved on the
  live site**: the Content-Security-Policy is sent as an HTTP header on every response, because a
  meta tag alone does not reach the comparison worker (decision 140). **A host that cannot send
  the header is not allowed.** The check `tools/browser-checks/csp-header.mjs` is run against the
  live site, not only against `vite preview`.
- **The release build** (Part A's checklist): the two fetched files are fetched, the build is made,
  and **`node scripts/check-release.mjs` FAILS** when the report's font, the reading model or
  either licence is missing. **The owner's answer of 2026-11-20 (section 10 item 2): the deploy
  build runs that check and fails, so a site without them is never deployed.** A developer's local
  build may still only warn.
- **The content security policy in production**: the built site carries the policy as a meta tag
  and the host sends the same text as a header. The test `scripts/csp-header.test.mjs` (part of
  `npm run check`) says the two are the same; the live check says the host sends it.

**Files touched:** `.github/workflows/` (new), the deploy configuration for Netlify (new, the
`netlify.toml` with the build command and the folder to publish), `docs/RELEASE_CHECKLIST.md`,
`tools/browser-checks/README.md`, the plan, the SPEC and the report.
**H1 adds** `netlify.toml`, `.github/workflows/check.yml`, `.github/workflows/nightly.yml` and
`docs/NETLIFY_SETUP.md` (all new).

**Done when:** every push runs `npm run check` in CI and the run is green on the branch, and the
browser checks and the stress suite run nightly; every change has a Netlify preview link where it
can be seen; the site is deployed and **the live site's header is the policy** (proved by the
check against the live site); **the deploy build fails when the font or the model is missing**, and
the deployed site compares a pair and makes all four exports, and the reading of a scanned page
works there.
**H1 is done when** the deploy build is proved twice in a clean copy of the repository (once green,
once failing with the missing file named), the two workflows are in the repository, the owner's
guide is written, and the checklist and the browser-checks README say what the nightly run covers
and what it does not. **H2 is done when** the live site's header is the policy, the deployed site
compares a pair and makes all four exports and reads a scanned page, and the preview link works.

### Part I: the launch

**Goal:** the site is online, a few people try it, the feedback is read, and it opens to everyone.

- **The launch message**: it leads with **the privacy promise** and the **all-in-one angle** (the
  ROADMAP's Stage 11, Launch). **The owner's answer of 2026-11-20 (section 10 item 9): the part
  drafts it and the owner approves the words.** The message says only what is true: nothing is
  uploaded, everything happens on the user's own device, and DiffDoc compares PDF, Word, TXT,
  Markdown, PNG, JPG, WEBP and SVG in one place.
- **The beta**: a **private** beta with a few people the owner picks (**the owner's answer of
  2026-11-20, section 10 item 3**), with the privacy promise at the top. What is asked of them:
  the format they use it for, what they expected, what confused them, and whether they would use
  it again.
- **The feedback**: it is collected in one place (a document, a form, an email) and read. Every
  piece of feedback is either **done**, **a Known limit** (with a line on the site), or **not for
  V1** (with the reason). Nothing is lost.
- **The release, one last time**: the whole checklist of Part A, run on the day, with the results.
- **What is not in the launch**: nothing is promised that is not measured (the phone figures are
  not promised on the site; the picture times are the ones that were measured).

**Files touched:** the launch message (a new document), the feedback document, `docs/ROADMAP.md`
(Stage 11 done), `docs/SPEC.md` (the decisions of the parts), `docs/STAGE11_PLAN.md`, `CLAUDE.md`.

**Done when:** the site is online and the live site's header is the policy; the launch message is
the owner's and leads with the privacy promise; the beta's feedback is read and every piece of it
is answered in one of the three ways above; the whole release checklist has been run on the day,
with the results written down; the ROADMAP's Stage 11 says what was done.

---

## 5. Test files, and the checks that failed or were skipped in Stage 10

**No `expected.json` changes** (decisions 4, 7 and 195 (f)). Stage 11 rebuilds no pair and adds
none, unless a part's fix would change a result, and then the part stops and tells the owner.

| What | Where | Made or checked in |
| --- | --- | --- |
| The release checklist and its baseline | `docs/RELEASE_CHECKLIST.md`, `review-shots/s11-a.md` | A |
| The release check for the fetched files | `scripts/check-release.mjs` | A |
| The Known limits groups and the one limits line | `packages/engine/src/model/messages.ts`, `apps/web/src/Home.tsx` | B |
| The About and Privacy sections | `apps/web/src/Home.tsx`, `apps/web/src/App.tsx` | C |
| The exports check on `md-03-bold-added`, ten times | `tools/browser-checks/exports.mjs` | A (the rate: 0 hung in 20 runs) |
| The browser runs (Firefox, **WebKit (not real Safari)**) and the phone runs on the two Android phones | `tools/browser-checks/*.mjs` | E |
| The CI workflow and the Netlify deploy configuration | `.github/workflows/`, `netlify.toml` | H |

### 5.1 Every check that failed, hung or was skipped in Stage 10, and what will be done

| # | What | Where it is written down | What Stage 11 does |
| --- | --- | --- | --- |
| 1 | **The exports check hangs on `md-03-bold-added`** after the PNG export, when it clicks Side by Side and waits for a picture pane a document result never has. **Intermittent**: 7,046 checks all passed in Part F1; the pair hangs in Part F2, on master too | `review-shots/s10-f2.md` section 7.3 and 8.1 | **Part A measured the rate: 0 hung in 20 runs** (10 on master, 10 on the branch). **The owner's change of 2026-11-21: the hang did not come back, so Part D is the four checks that failed, and the exports check is not touched.** It stays a Known limit: a run that does not finish is a failure, and the check is never weakened and no wait is raised |
| 2 | **The stress suite's browser run had one FAIL** (552 cases; the Node run's 515 cases had none). The cause was pdf.js's first load (about 75 MiB), not the file | `review-shots/s10-c4.md` section 1 and section 4 item 1; fixed by decision 190 (g) | **Part A**: the stress suite runs in both modes again, with the seed printed, and the result is in the baseline. A FAIL is written down as a FAIL, with the case kept |
| 3 | **The after-Cancel memory reading varies**: 152, 148 and 162 MB against the 161 to 162 MB bound, and 175 MB on one run of an earlier series (exit 1) | `review-shots/s10-e2.md` section 9 item 3; `review-shots/s10-e1.md` section 8 item 2 | **Part A**: the reading is run, with the forced collection's number and the unforced one both written down. **If it fails once, it is run again.** The bound is never raised and the check is never skipped |
| 4 | **The SVG site check's screenshot step failed on master** in Part D2 (the picture area's box is "not enabled" when it is clicked) | `review-shots/s10-d2.md` section 6 and section 7 item 3 | **Part A**: the check runs and its result is in the baseline. Part E2's own run says the whole check is **151 ok, 0 failed**, so this is **PROPOSED as closed**; Part A confirms it |
| 5 | **`tools/browser-checks/pdf-pages.mjs` could not run at all** until Part E1 gave the check its own harness page | `review-shots/s10-e1.md` section 8 item 6; fixed by decision 192 (f) | **Part A**: the check runs, and the after-Cancel reading is in the baseline (item 3) |
| 6 | **The slow pairs are not in `npm run eval`**: `md-06` and `md-07` are in `scored-slow.json`, and `img-22` with them | `answer-key/scored-slow.json` | **Part A**: `npm run eval:slow` is a line of the checklist, and it passes before a release |
| 7 | **The browser safety check does not cover the Markdown pairs**: the memory of a stopped Markdown reading is 714 MiB, over the line of a small refusal | decision 189 (e); `tools/browser-checks/markdown-limit.mjs` measures it | **Part A**: `markdown-limit.mjs` is a line of the checklist, next to the safety check. The gap is written down, not hidden |
| 8 | **The worst allowed Markdown file** (256 levels deep, about 10 MB) does not finish inside the 120 s of the Node time limit; the owner decides the fix | decision 187 (e); `review-shots/s10-c1b.md` section 7 | **The owner's answer of 2026-11-20 (section 10 item 7): option 1 — leave it.** The 1 MB size limit and the 60 s reading limit of decision 188 settle it for the user, and the SPEC's sentence is reworded (section 12.2). No new work is started. **Part A** writes down what the site's own limits do today |
| 9 | **The build only warns** when the report's font or the reading model is missing, and the build check does not look for either | `apps/web/vite.config.ts`, `scripts/check-build.mjs` | **Part A** (the release check, §2.2) and **Part H** (the deploy build). **The owner's answer of 2026-11-20 (section 10 item 2): the deploy build FAILS** when the font, the model or either licence is missing, so a site without them is never deployed; a developer's local build may still only warn |
| 10 | **The top bar's Privacy link goes nowhere** (`#privacy`, no such section) | `apps/web/src/App.tsx:102` | **Part C**: the Privacy page is built |
| 11 | **The Known limits section is 23 lines**, about 46 lines of text on a phone (2,151 px) | `review-shots/s10-f2.md` section 3.3 and section 8 item 2 | **Part B**: the grouping (section 6), **Option A** by the owner's answer (section 10 item 8) |
| 12 | **The limits line reads badly** and puts "text up to 10 MB" next to the separate Markdown line | `packages/engine/src/model/messages.ts:381-383` | **Part B**: the one line (section 7), **the proposal** by the owner's answer (section 10 item 8): 22 lines in 4 groups |
| 13 | **The picture over 120 megapixels is refused with the unsafe message**, which blames the user's own photo | `packages/engine/src/readers/raster/size.ts:21` | **Part B**: the message is **approved** (section 10 item 6): "This picture is X megapixels. DiffDoc opens pictures up to 120 megapixels.", with X from the file and 120 from `LIMITS` |
| 14 | **The 4,000 px cap's price is not said anywhere in the Known limits** (the A0 pair's proof is a change of about 2% of the page's width) | `review-shots/s10-e2.md` section 9 item 2 | **Nothing is added** (section 10 item 6): the page view already says "This page was drawn smaller, so very small changes may not show." (`MESSAGES.pageDrawnSmaller`), so the line is not written twice |
| 14b | **A crop shows only "Dimensions changed"**, and **a warm colour grade under the cut-off shows "No differences found."** | decision 92; ROADMAP Stage 11 (Wording, pictures) | **Not in V1** (section 10 item 6): both are written down as open in **the ROADMAP's list of what comes after V1**, with the reason. **Part G** writes that list |
| 15 | **The machine's speed changes by a factor of two between sessions**, so the numbers of two reports are not comparable | decision 191 (e); `review-shots/s10-d2.md` section 7 item 5 | **Every part**: the load is written next to every number, and a before and an after are measured in the same session |
| 16 | **The four photographs of Part F1 are the 1920-pixel thumbnails** (Wikimedia refused the originals with "429 Too Many Requests" on 2026-11-19) | `review-shots/s10-f1.md` section 7 item 3 | **Nothing to do**: the pictures are checked against the SHA-1 in `answer-key/CREDITS.md` and the answer key's width is 1920 anyway. Fetching the originals again is the owner's call and changes nothing |

---

## 6. The Known limits section: how to group it

**The owner's review of 2026-11-20.** The section is **23 lines** (the 14 of the reading of scanned
pages from Stage 7 and the nine of Part F2), of which **14 are about scanned pages**. On a phone
it is about **46 lines of text** over **2,151 px** (on a desktop of 1400 px, 1,417 px). It is a
wall of text, and the project's rule is that the UI stays simple. **The rules the grouping keeps:
no line is lost and none is written twice; every number still comes from `LIMITS`; the lines stay
information, never a change, never counted and never on a result screen.**

**The owner's answer of 2026-11-20 (section 10 item 8): Option A**, the four openable headings,
with the one limits line of section 7. The section after Part B is therefore **22 lines in 4
groups** (the separate "Markdown files are compared up to 1 MB." line becomes the second sentence
of the limits line, so one line goes and none is lost).

The four groups the lines fall into:

| The group | The lines | How many |
| --- | --- | --- |
| **Scanned pages** | the 14 of Stage 7 (English only; a page with text and a picture; a text layer that is not read again; a scan inside a Word file; handwriting; the quality of the scan; the letters that look alike; spacing; a paragraph split or joined; "Unsure"; a word read on one side only; the 50-page limit; the download of the engine and the model; one page at a time) **and** "Reading a scanned page on a phone is slow…" | 15 |
| **Pictures** | the false areas after a save; the small real change the slider finds; the many small areas after a move of a different sharpness | 3 |
| **Files and sizes** | the limits line (with the Markdown limit as its second sentence); the UTF-8 reading; the 1 KB = 1,000 bytes line | 3 |
| **Word** | "DiffDoc does not show where the lines and pages fall in a Word file." | 1 |
| **In all** | | **22** |

### Option A: four short headings, each one openable (**THE OWNER'S ANSWER**)

```
Known limits

▸ Scanned pages
▸ Pictures
▸ Files and sizes
▸ Word
```

Each heading is a native `<details>`/`<summary>`, so it works with the keyboard and with a screen
reader, and it opens to show the lines under it. **The phone shows four lines instead of about
46**, and every one of the 22 lines is one click away. **No line is lost and none is written
twice.**

### Option B: the same four headings, always open

```
Known limits

Scanned pages
  • Scanned pages are read in English only. …
  • A page with both text and a picture is not read. …
  …

Pictures
  • A picture that was saved again can show areas …

Files and sizes
  • Files over the limits are not compared: …

Word
  • DiffDoc does not show where the lines and pages fall in a Word file.
```

The section is as tall as it is today (1,417 px on a desktop, 2,151 px on a phone), but it reads as
four short lists instead of one wall. **Nothing is hidden**, which is its own kind of honesty: a
user sees everything without clicking.

### Option C: a short list on the home screen, the whole list on the About page

The home page keeps **four lines** (the four groups, each naming how many things are under it, with
a link), and the About page carries the whole grouped list, always open. The home page gets
short; the About page becomes a real page. **This is Option A plus Option B**, and it is the only
one that makes the home page short **and** keeps everything visible in one place.

### The recommendation

**Option A**, which is the owner's answer. It is the only one of the three that makes the phone
short, which is what the owner named as the problem, and it needs no second page. A user who
wants to know "does DiffDoc read handwriting?" opens **Scanned pages** and reads the answer; a
user who never opens anything sees four short headings and knows there are limits. It is also the
smallest change: the headings are four new words and a `<details>` around each group, and the
model holds the groups so the numbers still come from `LIMITS`.

**Option C** is the one to choose if the owner would rather the home page carried almost nothing:
it is Option A with the lines also on the About page, and the cost is a second place where the
same lines live (and the rule "no line written twice" then has to mean "no line written twice on
the same page").

**Option B** is the one to choose if the owner thinks a hidden limit is a hidden fault. It costs
nothing but the height, and the height is the thing the owner complained about.

**Neither Option B nor Option C was chosen** (section 10 item 8).

---

## 7. The limits line: one line that holds every limit

**The problem.** The line today reads:

> Files over the limits are not compared: a file up to 50 MB, a PDF or Word file up to 300 pages, a
> picture up to 50 megapixels, text up to 10 MB and SVG up to 10 MB.

and the next line says:

> Markdown files are compared up to 1 MB.

So the section says "text up to 10 MB" and then says Markdown is 1 MB, with nothing to say which
one a Markdown file gets, and the list runs the rule and its exception in the wrong order.

### Proposal (**THE OWNER'S ANSWER**, section 10 item 8)

> **Files over the limits are not compared: any file up to 50 MB, a PDF or Word file up to 300
> pages, a picture up to 50 megapixels, a plain text file up to 10 MB and an SVG file up to 10 MB.
> Markdown files are compared up to 1 MB.**

- **One line** (one bullet, two sentences), and **every number comes from `LIMITS`**:
  `anyFileBytes` (50 MB), `documentPages` (300), `imageMegapixels` (50), `textBytes` (10 MB),
  `svgBytes` (10 MB), `mdBytes` (1 MB).
- **The owner's sentence is kept word for word**: "Markdown files are compared up to 1 MB."
- **"a plain text file"** instead of "text file": that is what stops the line contradicting the
  Markdown sentence, because a Markdown file is not a plain text file in the reader's sense.
- **The separate Markdown line goes away** (it becomes the second sentence of this one), so the
  section has **22 lines** instead of 23, and the number in the SPEC (decision 164's last sentence)
  changes with it (section 12).

### The alternative (**not chosen**)

> **Files over the limits are not compared: any file up to 50 MB, a PDF or Word file up to 300
> pages, a picture up to 50 megapixels, a plain text file up to 10 MB (Markdown up to 1 MB) and an
> SVG file up to 10 MB.**

One sentence, the owner's words not kept, and the Markdown limit sits in its place in the list.
Shorter, and the order is the order of the formats. **The owner's answer of 2026-11-20: not
chosen** (section 10 item 8); the chosen line keeps the owner's sentence.

### What the line does not carry, and why

- **The 120 megapixel ceiling** (a picture over it is refused before a pixel is decoded): it is a
  different kind of limit from the others (a refusal, not a comparison), and the line would get
  long. **The owner's answer of 2026-11-20 (section 10 item 6): the message says it instead**
  ("This picture is X megapixels. DiffDoc opens pictures up to 120 megapixels."), and the line
  stays short.
- **The SVG's own limits** (100,000 elements and 256 levels of nesting) and the **phone warning**
  (about 100 pages or 25 megapixels): they are the limits of one format and of one kind of device.
  They are not in the line today either, and **this plan does not add them**.
- **The Markdown reading limit of 60 seconds**: it is a time, not a size, and the site says it when
  it happens ("This Markdown file is too complex for DiffDoc to read, so DiffDoc stopped.",
  decision 188 (c)).

---

## 8. The exports check that hangs

**What is known.**

- **It hangs in the check's own step after the PNG export**: the check clicks the **Side by Side**
  tab and waits for a **picture pane** (`tools/browser-checks/exports.mjs:482-491`, the
  `screenBoxes` fallback that opens the `pages` or `side` tab and waits for
  `.pv__panes .pv__pane`). A **document** result has no picture pane, so that wait can only end in
  its 60-second timeout; **on some runs the page stops answering and the wait never ends**
  (`review-shots/s10-f2.md` section 8.1).
- **It is intermittent, not always.** Part F1's run of the same check passed **all 7,046 checks**
  (`review-shots/s10-f1.md` section 6). Part F2's run passed 14 pairs (**6,594 checks**) and hung
  on `md-03-bold-added` (`review-shots/s10-f2.md` section 7.3). On **master** (`41f7823`) the same
  pair hangs in the same step, in a different mode and a different run, so it is **pre-existing**
  and not from Stage 10.
- **The page itself is not stuck in a loop**: a probe that opens the same pair and clicks the same
  tab says the page is alive and the view is drawn. The check's own PNG export of that pair is
  small and good (1,600 x 393 px, 48 KB), so the hang is not in the export.
- **Nothing was changed** in the check (the copy used to pin it down was deleted).

**What Part D does:** **the scope changed on 2026-11-21.** Part A measured the rate: **0 hung in
20 runs** (10 on master, 10 on the branch, `review-shots/s11-a.md` section 4), so **the hang did
not come back** and **Part D is the four checks of the baseline that failed** (decision 196 (d)):
the three stale tab expectations, the search check's crash, the after-Cancel reading and the
report's false sentence (decision 197). **The exports check is not touched by Part D**, and the
hang stays a Known limit: the check's own wait for the picture pane is 60 s and it goes on after
it (`tools/browser-checks/exports.mjs:487`), and a run that does not finish is written down as a
failure.

---

## 9. Questions for the owner

**All nine questions were answered on 2026-11-20.** The answers are in section 10, word for word,
and the parts that answer touches have been changed by them. This section is kept as the record of
what was asked and what the options were; where an option was chosen, the part says so and says
which one.

Each question has the options and the recommendation. The answers become section 10, and the parts
start after they are in.

### 9.1 The host for the deploy

**Answered 2026-11-20: option 1, NETLIFY** (section 10 item 1). The options below are the record
of what was asked; **only option 1 was chosen.**

The site must be deployed where **the Content-Security-Policy is sent as an HTTP header on every
response**, because a meta tag alone does not reach the comparison worker (decision 140). **A host
that cannot send the header is not allowed.** The file `apps/web/public/_headers` is already in
Netlify's format.

1. **Netlify** (**recommended**): the `_headers` file is already in its format, and it has deploy
   previews (the preview link of Part H comes free).
2. **Cloudflare Pages**: it also reads `_headers`, and it is very fast; the previews exist too, but
   the setup is a little more work.
3. **GitHub Pages**: it **cannot** send the header, so it is **not allowed** by decision 140.
4. **Another host** the owner already has.

**What the answer needs:** which host, and whether an account exists for it.

### 9.2 The check on every change in CI

**Answered 2026-11-20: option 1**, with the **ADD** about the deploy build (section 10 item 2).
Only option 1 was chosen.

1. **`npm run check` on every push and every pull request, and the browser checks and the stress
   suite on a nightly schedule** (**recommended**): the fast check on every change, the slow ones
   where there is time for them. The answer key runs on every change, as the hook runs it now.
2. **Everything on every change**: the slowest and the strictest, but every push waits about an
   hour and the browser checks need Playwright's browser in CI.
3. **Only the answer key on every change**: the fastest, and the least.

### 9.3 The beta

**Answered 2026-11-20: option 1**, a private beta (section 10 item 3). Only option 1 was chosen.

1. **A private beta with a few people the owner picks** (**recommended**): the feedback is read
   and the fixes land before the site opens to everyone.
2. **A public beta**: more feedback, and the fixes land after some users have seen the rough edges.
3. **No beta**: open to everyone at once.

### 9.4 The keyboard, the screen reader and the colours

**Answered 2026-11-20: a CORRECTION (section 10 item 4).** The owner works on Windows and has
**no Mac and no iPhone**, so **none of the options below was chosen**: VoiceOver is not possible,
and the reader is **NVDA (free) on the owner's Windows PC**, with a keyboard-only pass and a
symbol (+, -, ~) on the picture views' change boxes.

The options below are the record of what was asked:

1. ~~**The screen reader: VoiceOver (the owner's own Mac or iPhone), with a keyboard-only pass, and
   the picture views' boxes given a symbol**~~ (**not possible**: there is no Mac and no iPhone).
2. ~~**VoiceOver and NVDA** (if the owner has a Windows machine)~~ (**not possible**: there is no
   Mac).
3. **The keyboard and the colours only, no screen reader**: the least, and the ROADMAP's item 11.3
   is not covered. **Not chosen either.**

### 9.5 The phones

**Answered 2026-11-20: a CORRECTION (section 10 item 5).** The phones are the owner's **two
Android phones**: a **Motorola Edge 50 Pro** (the main one, for the stopwatch test) and an older
**Moto G60** (the slow one, timed too). **There is no iPhone and no Mac**, so every option below
that needs one is **not possible**, and none of the options was chosen as it was written.

The options below are the record of what was asked:

1. ~~**The owner's own Android phone for the stopwatch test, plus an iPhone for the iOS callout if
   one is available**~~ (**there is no iPhone**): the stopwatch test is what the files name
   (section 2.3), and the iOS callout is fixed in the code and written down as **not tested on a
   real iPhone**.
2. ~~**The Android phone only**~~: **the owner has two Android phones**, and both are timed.
3. ~~**An Android phone and an iPhone, both for the stopwatch test**~~ (**there is no iPhone**):
   both Android phones are timed, and the target for a phone is not in any file anyway.

### 9.6 The wording that is missing (Part B and Part G)

**Answered 2026-11-20 (section 10 item 6): item 1 APPROVED, item 2 NOT added, items 3 and 4 NOT
in V1** (they go into the ROADMAP's list of what comes after V1).

Four small pieces of wording, each with a proposal. The owner can approve each one, change it or
leave it out.

1. **The 120 megapixel refusal** (**approved**): a picture over 120 MP is refused with "This
   file couldn't be opened safely, so DiffDoc stopped.", which blames the user's own photo. The
   proposal, in the pattern of the size messages of the SPEC's section 8:
   > **This picture is 200 megapixels. DiffDoc opens pictures up to 120 megapixels.**
2. **The 4,000 px cap** (**not added**): the A0 pair's proof is a change of about 2% of the page's
   width, and a smaller one on a page that size may be missed at the cap. The proposal was:
   > A very large PDF page is drawn smaller, so a change smaller than about 2% of its width may not
   > show.
   **The page view already says it**, so the line is not written twice.
3. **The crop that says only "Dimensions changed"** (decision 92): the proposal was a card's words
   that say what was cut. **Not in V1.**
4. **The warm colour grade under the cut-off that says "No differences found."**: the proposal was
   a verdict under the cut-off that names what was under it. **Not in V1.**

### 9.7 The worst allowed Markdown file

**Answered 2026-11-20: option 1, leave it** (section 10 item 7), and the SPEC's sentence is
reworded as the plan says (section 12.2).

Decision 187 (e) says the worst **allowed** file (256 levels deep, about 10 MB) does not finish
inside the 120 s of the Node time limit, and that the owner decides the fix. The 1 MB size limit
and the 60 s reading limit of decision 188 now bound what a **user** can reach, so the file a user
cannot reach any more.

1. **Leave it as a Known limit** (**recommended**): the limits of decisions 187 and 188 already
   stop it, and one line of the Known limits says the Markdown limit. **The SPEC's sentence is
   reworded to say that the limits settle it**, and no new work is started.
2. **Look for a cheap count before the parser**, as the SVG's element count does (decision 189
   (c)): real work, and it would remove the last open item of Stage 10's Part C.

### 9.8 The Known limits section (section 6) and the limits line (section 7)

**Answered 2026-11-20: option 1** (section 10 item 8): **Option A** (the four openable headings)
**and** the proposal of section 7 (two sentences, the owner's Markdown sentence kept, **22 lines
in 4 groups**).

1. **Option A (the four openable headings)** and **the proposal of section 7** (**recommended**).
2. **Option B** (the four headings, always open) and the proposal of section 7.
3. **Option C** (a short list on the home page, the whole list on the About page) and the proposal
   of section 7.
4. **Option A and the alternative wording** of section 7 (one sentence, with "Markdown up to 1 MB"
   in the list).

### 9.9 The launch message

**Answered 2026-11-20: option 1** (section 10 item 9): the part drafts it and the owner approves
the words.

1. **The part drafts it and the owner approves the words** (**recommended**): the ROADMAP says the
   message leads with the privacy promise and the all-in-one angle, and those are the owner's
   words to own.
2. **The owner writes it alone**: no draft to react to.

---

## 10. Decisions (the owner's answers)

**The owner's answers of 2026-11-20, word for word.** Each answer names the part it changes.
**The items are numbered 1 to 9 in the order of the questions: item N is the answer to question
9.N.**

1. **9.1 Host: NETLIFY.** The owner creates the free account and connects the GitHub repo himself.
   Part H must list the owner's own steps (create the account, connect the repo, the build command
   and the folder to publish), and NEVER ask the owner to paste a password, a token or a key into
   any chat. If a key is needed, the owner puts it into GitHub's Secrets himself.
   *Changes Part H and section 1.*
2. **9.2 CI: option 1.** `npm run check` on every push and pull request; the browser checks and
   the stress suite nightly. **ADD: the DEPLOY build must run `scripts/check-release.mjs` and FAIL
   (not warn) if the font, the OCR model or their licences are missing, so a site without them is
   never deployed. Developers' local builds may still only warn.**
   *Changes Part A and Part H.*
3. **9.3 Beta: option 1,** a private beta with a few people the owner picks.
   *Changes Part I.*
4. **9.4 CORRECTION:** the owner works on Windows and has no Mac and no iPhone, so VoiceOver is
   not possible. The screen reader is **NVDA (free)** on the owner's Windows PC, plus a
   keyboard-only pass, plus a symbol (+, -, ~) on the picture views' change boxes.
   *Changes Part F.*
5. **9.5 CORRECTION:** the phones are the owner's Android phones: a **Motorola Edge 50 Pro** (the
   main phone, for the stopwatch test) and an older **Moto G60** (the slow phone, timed too).
   There is no iPhone and no Mac. So, in Part E:
   - "Safari" is checked only through Playwright's **WebKit**, and **every report must call it
     "WebKit (not real Safari)"**.
   - The iOS long-press fix (`-webkit-touch-callout: none`) **is added**, and written down as
     **"not tested on a real iPhone"**.
   *Changes Part E, section 2.2 item 1, section 2.3 and section 2.1's note.*
6. **9.6:** (1) **APPROVED:** "This picture is X megapixels. DiffDoc opens pictures up to 120
   megapixels." (X and 120 from the file and `LIMITS`). (2) **NOT added:** the page view already
   shows "This page was drawn smaller, so very small changes may not show." (3) and (4) **NOT in
   V1:** written down as open in the ROADMAP's list after V1.
   *Changes Part B and Part G.*
7. **9.7: option 1.** Leave it; the 1 MB and 60 s limits settle it. Reword the SPEC sentence as
   the plan says.
   *Changes section 12 (a new 12.2) and Part A.*
8. **9.8: option 1,** Option A (four openable headings) and the proposal of section 7 (two
   sentences, the owner's Markdown sentence kept; **22 lines**).
   *Changes Part B, section 6 and section 7.*
9. **9.9: option 1.** The part drafts the launch message and the owner approves the words.
   *Changes Part I.*

**In the order the questions were asked, with the parts they touch:**

| # | The question | The answer | The part |
| --- | --- | --- | --- |
| 1 | The host for the deploy (9.1) | **Netlify**, the owner's account, the owner's steps, no secret in a chat | H |
| 2 | The check on every change in CI (9.2) | **Option 1**, and the **deploy build fails** without the font or the model | A, H |
| 3 | The beta (9.3) | **Option 1**, a private beta | I |
| 4 | The keyboard, the screen reader and the colours (9.4) | **NVDA on Windows**, a keyboard-only pass, and a **symbol on the picture views' boxes** | F |
| 5 | The phones (9.5) | **Two Android phones**, and **WebKit (not real Safari)** | E |
| 6 | The wording that is missing (9.6) | The **120 MP message approved**, the **cap line not added**, (3) and (4) **not in V1** | B, G |
| 7 | The worst allowed Markdown file (9.7) | **Option 1**, leave it, and reword the SPEC's sentence | A, section 12 |
| 8 | The Known limits section and the limits line (9.8) | **Option A** and the **proposal of section 7** | B |
| 9 | The launch message (9.9) | **Option 1**, the part drafts it | I |

---

## 11. Known limits expected

- The privacy proof covers the formats and the exports the check runs; a format or an export that
  is not in the check is not proved by it.
- The stress suite is run by hand before a release; it is not part of `npm run check`.
- The browser checks and the stress suite run in CI on a **nightly schedule**, not on every change
  (the owner's answer of 2026-11-20, section 10 item 2), so a push is not proved by the slow
  checks.
- The picture times are the ones that were measured (a 12 MP pair about 4 to 5 s on the site, a
  50 MP pair about 18 to 28 s); the phone figures are the ones the owner's stopwatch gives, on
  **both** his Android phones, and they are not promised on the site before they are measured.
- The slider's floor stays at 0.05; how far below it the slider should go is in no file.
- The plain-region rule still decides a big region's label, so an edit over a smooth region can
  still read as Area added or Area removed (decision 117).
- The false areas of G2 stay, and a recolour to a colour of the same brightness is still missed at
  the default sensitivity. The small real edit missed at the default stays missed. The moved
  pictures of a different sharpness still show many small areas. All three are said on the site.
- The 50-megapixel picture pair still holds about 1 GB in the browser (the owner's acceptance of
  2026-11-16).
- A PDF's pages are drawn at 150 dpi for the picture comparison, and a page bigger than 4,000 px is
  drawn smaller. **The cap's price is not in the Known limits** (the owner's answer of 2026-11-20:
  the page view already says "This page was drawn smaller, so very small changes may not show.").
- The Word layout is not shown, and the files above the V1 limits are not compared; both are said
  on the site.
- The Firefox, **WebKit (not real Safari)** and phone runs cover a **subset** of the checks; a
  browser that is not run is not proved by them, and **no real Safari and no real iPhone is ever
  run**, because the owner has no Mac and no iPhone.
- The **iOS long-press fix** is in the code and is **not tested on a real iPhone**.
- The 1 to 2 stray tiles at some fractional ratios are not traced, unless Part G traces them.
- The keyboard and the screen reader pass is **NVDA on Windows**, one reader, not every reader.
- **A crop that shows only "Dimensions changed"** and **a warm colour grade under the cut-off that
  shows "No differences found."** are **not in V1**: they are in the ROADMAP's list of what comes
  after V1.
- The worst allowed Markdown file does not finish inside the Node time limit. **The owner's answer
  of 2026-11-20: leave it** — the 1 MB size limit and the 60 s reading limit settle it for the
  user, and the SPEC's sentence says so.

---

## 12. The SPEC lines to be reworded, for the owner's approval

**No SPEC decision is written by this plan**: each part writes its own decision when it is built,
as Stages 8, 9 and 10 did. These are the lines that have to change with the answers, and they
are written **only after** the owner has approved them.

### 12.1 Decision 164's last sentence (the number of the lines)

Today (after decision 195 (e)):

> The known limits are a list of plain lines (**23 lines** at this decision); the numbers in them
> come from `LIMITS` (locked decision 5). They are information, never a change, never counted and
> never on a result screen.

**PROPOSED** (the grouping of section 6 and the one line of section 7 are **approved**; the number
is now known):

> The known limits are a list of groups of plain lines (**22 lines in 4 groups** at this decision);
> the numbers in them come from `LIMITS` (locked decision 5). They are information, never a
> change, never counted and never on a result screen.

Why: the number of lines changes with the answers, and the sentence must be true when it is read
(the same kind of number as the "14 lines" it replaced). **The exact number is written when the
part is built**, and it is 22 unless the part's own words change a line.

### 12.2 Decision 187 (e): the worst allowed Markdown file

Today:

> (e) **What this decision does not settle.** The worst **allowed** file (256 levels deep, repeated
> to about 10 MB) does **not** finish inside the 120 s of the Node time limit: the parser runs out
> of memory. The limit stops the deep file; it does not make a big file with the deepest allowed
> nesting safe. The measurements, the three shapes of that file and the options for a fix are in
> `review-shots/s10-c1.md`, and **the owner decides the fix**; nothing is changed here.

**PROPOSED** (the owner's answer of 2026-11-20, section 10 item 7: **option 1 — leave it**):

> (e) **What this decision does not settle, and what settles it.** The worst **allowed** file (256
> levels deep, repeated to about 10 MB) does **not** finish inside the 120 s of the Node time
> limit: the parser runs out of memory. The limit stops the deep file; it does not make a big file
> with the deepest allowed nesting safe. The measurements, the three shapes of that file and the
> options for a fix are in `review-shots/s10-c1.md`. **The owner's decision of 2026-11-20: the
> limits of decision 188 settle it for the user** — a Markdown file is compared up to 1 MB and its
> reading is stopped after 60 seconds, so no file of that shape reaches the parser — and **no
> further work is done**.

### 12.3 The ROADMAP's Stage 11 section

When the stage is done, the ROADMAP's Stage 11 gets a **Done (date)** block, as Stage 10's does:
what each part did, the owner's answers of section 10, the figures of the phone test and the
browsers, and what was **not** finished.

**The ROADMAP's list of what comes after V1** also gets the two items that are not in V1 (the
crop that shows only "Dimensions changed", and the warm colour grade under the cut-off that shows
"No differences found."), with the reason. **That edit is Part G's, and it is not made by this
plan.**

### 12.4 The CLAUDE.md's "Current stage"

It says what is done and what is next, in the way Stage 10's does: the parts that are built, the
answer key's count, and the next part.

---

**What Stage 11 hands on.** Nothing: it is the last stage of V1. What it leaves is the **launch**
itself (Part I), the **Known limits** as they then stand, and the **feedback** of the beta.
