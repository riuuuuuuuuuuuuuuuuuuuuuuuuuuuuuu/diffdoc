# Stage 12 plan: Text & Code

**State (2026-11-28: Part G is built: the homepage's four cards.)** Branch `claude/s12-g` from master
(`235950f`). **The owner's decision 4 of 2026-11-24 and the plan's section 9.** The "Supported
formats" row has **four cards**: **Documents, Text & Code, Images, Vector**, in the mockup's own card
style (the icon tile, the title and the small line of format names). **Documents lists only PDF and
DOCX** (TXT and MD move to Text & Code); **Images** lists PNG, JPG, JPEG and WEBP; **Vector** lists
SVG; **nothing says "coming soon"**. **Documents and Text & Code are real buttons** with
`aria-expanded`: tapping one opens its groups under it, and a group (a real button with its own
`aria-expanded`) opens all its formats as a plain list. **One level is open at a time**, tapping an
open card closes it, and **opening never moves the focus**. The name of every button **starts with
the words that are on it** (WCAG 2.5.3): "Documents PDF DOCX and more" and "Text & Code TXT MD JS
and more". **On a desktop the groups open in ONE full-width panel under the whole row of cards** (the owner's
answer 12.17 of 2026-11-29; the four cards stay one even row, the formats of the group that is
open have a heading with the group's name, and on a phone the list opens inside the card), and
**The Text & Code groups and their formats are drawn from the engine's own catalogue**
(`packages/engine/src/intake/codeFormats.ts`: its six groups and every one of its 156 entries), never
written out by hand: the web test says that every entry of the catalogue is listed under its group
exactly once, that **every listed format is one the engine accepts** (each one is run through
`checkFiles`), and that **nothing is listed that the engine refuses**. **The display names of the
catalogue are NOT changed in this part**: the table of every name (the name today and the one this
part proposes) is in the report (`review-shots/s12-g.md`) for the owner to approve first. **The
checks**: the home screen **269 checks**, the keyboard walk **126 checks in Chromium, in Firefox and
in WebKit**, the names check **48 checks in Chromium, in Firefox and in WebKit** (**WebKit CAN run on
this machine** with `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1`; the first round's sentence that
it could not was wrong, and the report's own line, `review-shots/s12-g.md` "For the owner" item 2,
is: "**WebKit CAN run on this machine** (round 2's correction): with
`PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1` the keyboard walk and the names check pass in
**Chromium, Firefox and WebKit** (126 and 48 checks in each). The sentence here was wrong and is
corrected by round 2 and round 3."), the dark mode **162 checks in each colour scheme**, the
forced-colours mode **31 controls on the home screen, every one of them with its ring**, the states
**30 of 30**, the SVG site **151 ok**, the privacy check **143 checks**, the probe **15 of 15**, the
web tests **419** (10 new) and the answer key **163 pairs at 0 missed changes and 0 false alarms**.
**No expected.json changed, no golden file changed, no protected file changed, no new dependency,
and the engine was not touched at all** (the catalogue is read by a relative path, so the engine's
own files and its public surface are exactly as they were). **The report is `review-shots/s12-g.md`.**
**Stage 12 is done (2026-12-07): Parts A to L are built, and SPEC decision 206 holds them.** The
State line above is Part G's own record and stays as it is; what Part G wrote as "Part H is next"
is replaced by this sentence, because Parts H, I, J, K and L are built (the reports are
`review-shots/s12-h.md`, `s12-i.md`, `s12-j.md`, `s12-k.md` and the stage report
`review-shots/s12.md`).

**State (2026-11-28: Part F is built: paste text instead.)** Branch `claude/s12-f` from master
(`eb5a0f7`). **The owner's answers of 2026-11-24, questions 12.6 and 12.7, and the wording of
2026-11-28.** **The disclosure** (`apps/web/src/Home.tsx`): a small **native `<details>`** under the
two upload boxes, worded **"Paste text instead"**, **closed by default**, in the site's own look
(the Known limits' own disclosure). **The upload boxes stay the first thing on the screen and do
not move**; the Compare Files button moves down by the height of the closed disclosure (the
owner's answer of 2026-11-28, question 12.16: the disclosure **stays** under the two upload boxes
and above Compare Files, "Compare Files moves down while the paste is open"). Opened,
it shows **two text areas**, labelled **"Old text"** and **"New text"** (the owner's wording of
2026-11-28, real `<label>` elements), and the button **"Compare pasted text"**, a **real disabled
button** (`disabled`) until **both** boxes hold at least one character (IN-7, the rule of the
Compare Files button). **The limit**: each box's text is measured in **UTF-8 bytes**
(`TextEncoder`), and a text over **`LIMITS.textBytes`** (10,000,000 bytes) is **refused before
the comparison starts** (IN-5) with **the same message a file over the limit gets** ("This file is
10.1 MB. DiffDoc compares files up to 10 MB."), the box is **flagged** the way a refused file is
flagged, and the button is off. **The comparison**: the two texts become **two in-memory text
files**, read by the **TXT reader** through the **same front desk** (`checkFiles`) and the **same
worker**, exactly like two `.txt` files. **The names**: the front desk recognises a file by its
ending (`packages/engine/src/intake/detect.ts:69`), so the two in-memory files are named
**"Pasted old text.txt"** and **"Pasted new text.txt"**, and the site shows **"Pasted old text"**
and **"Pasted new text"** on the result screen, in File details and in every export. **Nothing is
sent anywhere**: the texts live in the page's memory and in the worker. **The privacy proof**
(`tools/browser-checks/privacy.mjs`) watches the paste path too: a comparison of two pasted texts
and their four exports, with every request watched; it **fails** when a request leaves our origin
(the proof is in the report). **The checks**: the keyboard walk **84 checks in Chromium, in Firefox
and in WebKit**, the names **40 checks in each**, the dark mode **138 checks in each** scheme, the
home screen **89 checks**, the privacy check **143 checks**, the states **30 of 30**, the code view
**85 checks**, the probe **15 of 15**, the answer key **163 pairs at 0 missed changes and 0 false
alarms**, and the web tests **409** (8 new). **Two real faults were found and fixed**: the site's
**blue buttons had no focus ring** (their own glow was a rule of the same weight as the site's
ring: the keyboard walk found it on the first blue button it reached), and **WebKit does not
scroll a focused text area into view** (the site scrolls the box the user is typing in into view
itself). **No expected.json changed, no golden file changed, no protected file changed, no new
dependency**, and the engine changed **only** by six MESSAGES entries (the four words of the
disclosure and the two names). **The report is `review-shots/s12-f.md`.** **Part G (the homepage)
is next.**

**State (2026-11-27: Part E4 is built: the code family's limit and the colours' size rule.)** Branch
`claude/s12-e4` from master (`9ca4a94`). **The owner's answer of 2026-11-27, question 12.15, word
for word: "12.15 Files read by the line reader are compared up to 1 MB each (not 10 MB). The syntax
colours are drawn only when BOTH files of the pair are 100 KB or less; a bigger pair is drawn
without colours, with one quiet line above the view: 'Colours are off for files over 100 KB, so the
view stays fast.'"** **The limit** (`LIMITS.codeBytes`, `packages/engine/src/model/limits.ts:30`):
**1,000,000 bytes** (the same byte rule as the Markdown limit: MB means 1,000,000 bytes), **checked
before anything is read**, like the other limits: a code file over 1 MB is refused with the
Markdown wording, **"This file is 1.1 MB. DiffDoc compares files up to 1 MB."** (the same function,
`MESSAGES.fileTooLarge`, and the number read from `LIMITS`). **A pair the pairing rule sends to
the line reader is held to 1 MB on BOTH sides**: a `.txt` of 2 MB against a `.md` is refused, and
the refusal names the file that is over the limit, even though a `.txt` on its own may be 10 MB. A
`.txt` with a `.txt` keeps 10 MB, and a `.md` with a `.md` keeps 1 MB. **The home screen's limits
line**: only its last sentence changed, **"Markdown and code files are compared up to 1 MB."** (the
number comes from `LIMITS`, and the Markdown limit and the code limit are the same number, so one
number is true of both; nothing else in the line or in the Known limits changed). **The colours'
size rule** (`apps/web` only, one named constant, `apps/web/src/codeSize.ts`): **100 KB, as 100,000
bytes** (the site's own rule: 1 KB = 1,000 bytes, as `LIMITS` uses 1 MB = 1,000,000 bytes); the
highlighter is **not loaded and not run** when either file of the pair is over it, and
the quiet line **"Colours are off for files over 100 KB, so the view stays fast."** (a MESSAGES
entry, `packages/engine/src/model/messages.ts`) is shown above the view, in the site's own
quiet-line style. **Measured in Chromium on the built site** (the machine idle, the load printed):
the 1 MB code pair (Part E3's own, byte for byte) is drawn in **5.8 s, 7.1 s and 6.1 s** (the
median **6.1 s**) with **2,264 to 2,297 MB** of browser memory, and the switch to Text View takes
**6.7 s** and the switch back to Side by Side **12.5 s** (with the colours, Part E3 measured 25 to
42 s and 76 to 182 s). The 100 KB pair has the colours (**40,468 token spans**) and no quiet line;
a 101 KB pair has none and the quiet line. The checks: **the code-view check 85 checks**, **the
states check 30 states, 30 OK**, **the privacy check 130 checks, all passed**, **the probe 15 of
15**, and the answer key **163 pairs at 0 missed changes and 0 false alarms**. **No expected.json
changed, no golden file changed, no protected file changed, no new dependency, and the engine's
results do not change** (the colours never change a result). **The report is
`review-shots/s12-e4.md`.**

**Round 2 (2026-11-28: "100 KB" is 100,000 bytes.)** The owner's answer of 2026-11-27, question
12.15, is **accepted**, and one point was corrected: **"100 KB" means 100,000 bytes**, the site's
own rule (the Known limits say "Sizes use 1 KB = 1,000 bytes, as macOS, Android and iPhone do"),
and the same rule `LIMITS` uses for its megabytes. The first round of this part used 102,400 bytes
(the Windows number), which was the reviewer's mistake and the wrong one for this site. **The one
constant changes** (`COLOURS_MAX_BYTES`, `apps/web/src/codeSize.ts`: 102,400 → **100,000**), and
**nothing else changes**: the owner's words in question 12.15 are untouched (one note sentence was
added after them), the engine is untouched, the limit of 1 MB is untouched, the quiet line's
wording is untouched, and **no result changes** (the colours never change a result). **The tests**
now use 100,000 and 100,001 bytes, and **the browser** shows the colours on a pair of exactly
100,000 bytes and the quiet line on a pair of 100,001 bytes.

**State (2026-11-27: Part E2 is built: the syntax colours.)** Branch `claude/s12-e2` from master
(`05eecff`). **The owner's answer of 2026-11-27, question 12.14: "Colours, all languages."** A
code result is drawn with the syntax colours, with **every grammar refractor 5.0.0 ships**
(`refractor/all`), **inside the views that already exist** (Side by Side, Redline, Text View; no
new tab). **The highlighter is a chunk of its own, fetched only when a code result is on the
screen**: the home page and every result that is not code load nothing of it (the code-view check
prints the list of the JavaScript files each page loads), and **while the chunk loads the code is
drawn Plain**, then the colours appear and nothing else moves. **The grammar table**
(`apps/web/src/codeLanguages.ts`) holds **every class (3) ending and whole name of the catalogue
(136 of them)**, the ending deciding first and the whole name second (without regard to case); a
type refractor has no grammar for is drawn Plain: **15 of them** (`.asm`, `.astro`, `.err`,
`.fish`, `.move`, `.out`, `.rules`, `.s`, `.svelte`, `.vue`, `.xsl`, `.xslt`, `gemfile.lock`,
`go.sum`, `yarn.lock`). **The colours are class names only** (`.tok-keyword` and the like, in
`styles.css`, both schemes), **never a `style="..."` attribute**, and the owner's rule of
2026-11-27 holds: **every token colour's hue is between 190 and 320 degrees** (the blues, the
indigos, the purples and the magentas), away from the red, the yellow and the green, and every one
of them **passes 4.5:1 on the code background and on the two tints of the change marks** in both
schemes (the web test measures the hue and the contrast and prints the table). **The licence of
the syntax colours is served** (`/licences/refractor-LICENSE.txt`, the package's own MIT licence,
which carries Prism's copyright as well) and **named in the Privacy section**, and **the release
check fails without it**. **The search's blue mark works inside a coloured line**, and **the
forced-colours mode gives the colours way to the system's own** (the rings stay). **The new check
`tools/browser-checks/code-view.mjs`** (a real .js pair and a real .py pair, a desktop and a phone,
light and dark) passes **85 checks in Chromium and 84 in Firefox and in WebKit**, and it is a step
of the nightly. **The cost at the limit**: the **10 MB code pair (344,650 lines) cannot be drawn
in the browser at all**, with the colours and without them (the page stops answering after about
183 s, the renderer needs over 3.2 GB on a 3.9 GB machine, and the result is never drawn); the
1 MB pair takes **31.2 s without the colours and 32.4 s to 46.5 s with them** (69,000 rows, 347
cards). **The bytes**: the main bundle grows by **6,261 bytes** (445,614 → 451,875) and the
highlighter's chunk is **644,814 bytes**, fetched only for a code result. **No engine change**
(the colours live only in `apps/web`: they never change a result), **no expected.json change, no
golden file change, no protected file change**, and the one new dependency is **refractor, pinned
exactly to 5.0.0** (`npm audit`: 0 vulnerabilities). **The report is `review-shots/s12-e2.md`.**

**State (2026-11-26: Part D, round 2: the owner's answers of 2026-11-26.)** Branch `claude/s12-d`
from `fce52f2`. **The fourth new label "Line moved"** (the code family's own move label, with the
move rule of locked decision 1 kept: Modified, the old and the new place linked, never an add plus
a remove; prose and Markdown keep "Paragraph moved" exactly as today), **the code family's Ignore
row** on the site (the same three switches as a `.txt` result: Ignore spacing, Ignore capitals,
Ignore punctuation; the one change in `apps/web`, the code row in `IGNORE_SWITCHES`), **the Stage
3 pairing rule kept for code** (a line that shares less than half its words with the old line
stays "Line removed" plus "Line added"; no engine change), and **the 10 MB limit unchanged** (Part
K measures a 10 MB code pair in the real browser, and the owner decides then). **The tests**: the
moved-block test of `packages/engine/src/readers/code/read.test.ts` now expects "Line moved", and
a new test in `apps/web/src/IgnoreRow.test.tsx` says a code result has the three switches and no
Ignore formatting. **The report is `review-shots/s12-d.md`, section "Round 2".**

**State (2026-11-26: Part D is built: the line reader.)** Branch `claude/s12-d` from master
(`3c3c15d`). **The new file `packages/engine/src/readers/code/read.ts`** reads a file of the
Text & Code family's class (3) **one line at a time**: the **same line-ending rule as the TXT
reader** (CRLF and CR become \n, a byte order mark is dropped), the file split on \n, **one block
per line, every line kept (the empty ones too: the owner's decision of 2026-11-26, question
12.9)**, and **the line's own number as the block's place**. Nothing else is done with the bytes:
no parsing, no eval, nothing run (the plan's section 6; the grep of that section is in the
report). **The format family in the model** (`model/file.ts:4`) gains **`code`**, the family the
line reader's files are reported as, and **the front desk** gives the pair's reader
(`pairReader`) the format **both** sides are read by: **every class (3) ending and name is
accepted and read by the line reader**, and a file of the family whose bytes are not text is
**damaged** (probe 8 gives the damaged message now). **The three new labels** "Line added",
"Line removed" and "Line changed" (`model/catalogue.ts:37`), with the location "Line N" and the
content type Text. **The empty line** of question 12.9: an empty line added or removed is
**Minor**, and **Ignore spacing hides it**. **The whole names ignore upper and lower case**
(question 12.8): `dockerfile`, `Dockerfile` and `DOCKERFILE` are one name, and the ending still
decides first (`Dockerfile.txt` is a `.txt` file, read by the TXT reader). **The prose path is
byte for byte unchanged** (`txt-golden.json` is untouched and its test passes untouched), and so
is the Markdown path. **The tests**: the new `packages/engine/src/readers/code/read.test.ts`
(14 tests) and the changed assertions of `packages/engine/src/intake/codeFormats.test.ts` (the
class (3) files are accepted now), `packages/engine/src/intake/intake.test.ts` and
`packages/engine/src/readers/md/read.test.ts` (every changed assertion is in the report).
**`npm run check` passes: 876 tests, 876 pass, 0 fail** (860 before this part), the web tests
**30 test files, 386 tests**, and the answer key **163 pairs, 0 missed changes, 0 false
alarms**. **`node tools/probe-text.mjs`: 15 of 15 probe runs match** (the expectations of probes
7, 8 and 9 are Part D's now; the rest of the script is untouched). **The line reader near the
limit** (the plan's section 13): a file of **344,650 lines (9,997,114 bytes, just under the
10,000,000-byte text limit)** against an edited copy (one word changed every 1,000 lines, one
line added, one removed): **`compareFiles` in 9.76 s, 10.23 s and 11.20 s**, **the peak RSS
1,414.1 MB, 1,414.2 MB and 1,415.9 MB**, and **3,448 cards** (3,446 Line changed, 1 Line added,
1 Line removed), three runs, each in its own process, the 1-minute load **1.42, 1.40 and 1.34**
before them; a file of **345,000 lines (10,007,334 bytes)** is **refused** ("This file is 10.1
MB. DiffDoc compares files up to 10 MB."). **No limit was changed.** **The site**: the built
site shows a code result (the change list with the Line cards and their lines, the four document
tabs, every line with its number in the views, the changed words marked), with **no console
error, no policy violation and no request outside our origin**, but **the site needs one line**
(`apps/web/src/Result.tsx:216`: the `IGNORE_SWITCHES` table has no `code` row, so a code pair
shows **no Ignore row at all**) — **the owner decides; nothing in `apps/web` was changed**. **No
expected.json changed, no golden file changed, no protected file changed, no site code changed,
no new dependency.** The report is `review-shots/s12-d.md`.

**State (2026-11-26: Part C is built: the recognition rules, the catalogue.)** Branch `claude/s12-c`
from master (`4d265ea`). **The new file `packages/engine/src/intake/codeFormats.ts`** holds **every
ending and every whole name of section 4, each exactly once: 156 entries** (126 endings, 28 whole
names, 2 name patterns), **11 of class (1), 9 of class (2) and 136 of class (3)**, in the six groups
of section 4 (13, 12, 59, 22, 20 and 30). **The front desk** looks at the **ENDING first and the
whole NAME second** (a name is used only when the file has no ending, or an ending that is not in the
table; a name never overrides an ending); the endings are matched in lower case, as they always were
(`extensionOf`), and the names are matched **exactly** (the case matters). **The text-byte check stays
exactly as it is**: a NUL byte in the first 8 KB means the file is not text, and a file whose ending is
one of ours (class (1) or (2)) but whose bytes are binary is **damaged** ("This file is damaged and
couldn't be opened."); **the class (3) files keep today's message, for text bytes and for binary bytes
alike** (probe 8 is a binary .py file, and it is still refused as unsupported). **The pairing rule**
(the owner's answer of 2026-11-24, question 12.1, quoted word for word) is in **one function**,
`pairReader`: it takes the two files' readers and gives the reader of the pair (the same reader when
the two are the same, the line reader when they are not). **At the end of this part:** the class (1)
files are exactly as today; **the class (2) files (text, rst, adoc, asciidoc, org, tex, bib, mdx and
the name `.cursorrules`) are accepted and read by the TXT reader**; **the class (3) files are still
refused with today's message, word for word** ("DiffDoc doesn't support .js files. It compares PDF,
DOCX, TXT, MD, PNG, JPG, WEBP and SVG."), until Part D builds the line reader; and **a pair whose rule
gives the line reader (a `.md` with a `.txt`) is still refused with today's message** ("These two
files can't be compared with each other. Choose two documents of the same type, two images, or two SVG
files."). **No ending is ever sent to the TXT reader as a stop-gap.** **No user-facing wording
changes in this part**: the "it compares" sentence, the pairing refusal and the About text are as they
were, and the **proposed new wording is in `review-shots/s12-c.md` for the owner to approve in Part
H**; nothing on the site changed. **The tests** are in the engine's own test files: the new
`packages/engine/src/intake/codeFormats.test.ts` (17 tests) **reads the plan's section 4 and compares
it with the table** (0 differences), says that no ending and no name is in the table twice, gives
every class (3) ending today's message, gives every class (2) ending the TXT reader and one card for
one changed word, gives the pairing rule's reader for every row of section 5, and holds the name rule
(`Dockerfile`, `Makefile` and `.gitignore` are recognised by their name; `CMakeLists.txt` is read by
the TXT reader because the ending wins; `package.json`, `go.mod` and `yarn.lock` are refused with
today's message). **`npm run check` passes: 860 tests, 860 pass, 0 fail** (843 before this part),
the web tests **30 test files, 386 tests**, and the answer key **163 pairs, 0 missed changes, 0 false
alarms**. **`node tools/probe-text.mjs`: 15 of 15 probe runs match section 3.** **No expected.json
changed, no golden file changed, no protected file changed, no site code changed, no new
dependency.** The plan's two loose ends are fixed in this part: the Part B bullet now says that
**vitest starts one worker per test file (30 files), at most 8 at a time** (measured in Part B2), and
the two common-module endings of section 4 are named **CommonJS** (the plan's "the common-module
format" was a reviewer's wording slip). The report is `review-shots/s12-c.md`.

**State (2026-11-26: Part B2 is built: the probes of section 3 are in the repository, and the line
reader's shape is measured.)** Branch `claude/s12-b2` from master (`3178731`). **`tools/probe-text.mjs`
(new)** holds the ten probes of section 3 (probes 1-7, 8, 8b and 9): it writes every pair into a
**new temporary folder** (`os.tmpdir()` + `mkdtemp`), never into the repository, **deletes that folder
at the end** (also when it fails), prints the bytes of both files with `od -c` and the engine's raw
result, and calls `compareFiles` exactly as `packages/engine/src/compare/txt-golden.test.ts` calls it.
**15 of 15 probe runs match section 3** (the ten probes: probes 1-4 run a second time with Ignore
spacing on, and probe 7 runs a second time with the same bytes named `.txt`), **the exit code is 0**,
and the script says which part changes the results of probes 7, 8 and 9 on purpose (Part C and Part D).
**The line reader's shape is measured with today's engine, as a PROXY**: the line reader (Part D) does
not exist yet, so the shape is a `.txt` file whose lines are separated by blank lines, which makes
today's TXT reader give **one block per line**. **1,000, 5,000 and 10,000 lines**, three pairs each
(the file against an exact copy with a different name; the file against an edited copy: one word changed
on every 100th line, one line added at the middle and one line removed near the end; the same edit
without the blank lines, so one big paragraph), **each comparison in its own fresh `node` process, three
times**, with the time of `compareFiles`, the peak RSS and heapUsed and **the 1-minute load next to every
number**. **The edited copy gives exactly what the edit says: 12 cards (10 Text changed, 1 Paragraph
added, 1 Paragraph removed) at 1,000 lines, 52 (50, 1, 1) at 5,000 and 102 (100, 1, 1) at 10,000**; the
same file against itself gives **0 cards**, and the same edit without the blank lines gives **1 card**.
**The median time of `compareFiles`: 83.0 ms (1,000 lines, the same file), 92.7 ms (1,000, edited),
231.5 ms (1,000, one paragraph), 337.9 / 354.3 / 604.1 ms (5,000), 425.0 / 551.4 / 1,241.2 ms (10,000)**;
**the highest peak RSS: 110.9 / 108.6 / 117.0 MB (1,000), 144.2 / 144.0 / 153.4 MB (5,000), 162.2 /
162.5 / 198.1 MB (10,000)**. **`npm run check` on an idle machine (load 0.03 when it started): 3 min
20 s**; the engine's own tests **843 tests, 843 pass, 0 fail**; the web tests **30 test files, 386
tests, all passed**; **vitest starts one fresh worker for each of the 30 test files over the whole run**
(its own summary line: "Isolate 30 workers spawned"), and **at most 8 of them run at the same time**
(measured on 2026-11-26, Part B2: 378 samples every 0.2 s during the web tests, the highest count 8 and
usually 7) on **8 CPUs**, so **whether this causes the 15 s test timeouts in section 13 is not proven**;
the answer key **163 pairs, 0 missed changes, 0 false alarms**. **Nothing is changed about it: no timeout
is raised, no check is skipped, no worker count is changed.** **No expected.json changed, no golden file
changed, no protected file changed, no engine or site code changed, no new dependency.** The reviewer's
correction of round 7 is in the State line above: md-06 "reached the 60 s stop on every machine measured
so far (this one and GitHub's)". The report is `review-shots/s12-b2.md`.

**State (2026-11-26: Part B1 is built, the two red workflows are fixed. The proof is the GitHub run
of the pushed branch.)** Branch `claude/s12-b1` from master (`f814fcb`). **The Check workflow** failed
on exactly one engine test (the PDF layout test of `readers/pdf/layout.test.ts`, which called
`compareFiles` without pdf.js's standard fonts, so the title's size change was not drawn on the
GitHub machine): **the test helper now passes `{ pageEnvironment: nodeEnvironment() }`**, exactly as
`compare/pageLayout.test.ts` does, **no assertion and no expected value changed**, and the whole
file passes three times in a row (32 tests, 32 ok, 0 fail each time). **The Nightly workflow** failed
in `safety.mjs` because the git-ignored 53 MB PDF of `unsafe-05-over-every-limit` was not built: the
nightly's "made on demand" step now runs `node scripts/build-oversized-pdf.mjs` as well (the file is
made, is deterministic and stays out of the repository), **and it now runs the two builders the
owner approved on 2026-11-25, `python3 tools/browser-checks/make-mockup-pair.py` (the
`pairs/mockup-notes` pair, which `states.mjs` reads) and `node tools/browser-checks/make-export-pairs.ts`
(the `pairs/export-real-photo-png` and `-webp` pairs, which `exports.mjs` reads), so every file a
nightly step needs is now either in the repository or made by an earlier step.** **`npm run check`
passes: 843 tests, 843 pass, 0 fail, and the answer key at 163 pairs, 0 missed changes, 0 false
alarms.** **No expected.json changed, no golden file changed, no protected file changed.** The answer
key's runner now passes pdf.js's fonts too (scripts/eval.mjs), the same fix as the test. **The
filters check now waits for the row to open (the race in the check, not in the site), and every
nightly check runs even when an earlier one fails.** **The Word result's Cancel is now pressed when
the screen says the picture step is running, the switches state waits for the box and the message,
and the nightly's checks run only after the setup has finished.** **A failed screenshot in the
states check is now a note, not a PROBLEM.** **The states check's too-complex Markdown is now
md-06, the file that reached the 60 s stop on every machine measured so far (this one and GitHub's).** The report
is `review-shots/s12-b1.md`.

**State (2026-11-24: the plan is written. No part is built.)** Branch `claude/s12-plan` from
master (`7bad643`). **PLAN ONLY: no product code, no test change, no answer-key change.** The
probes of section 3 were run on the development machine; the raw output is pasted there.

**Stage 12 is the first of four new-format stages** (the owner's order of 2026-11-24): Stage 12
Text & Code, Stage 13 more Documents (ODT and RTF first, then DOC), Stage 14 spreadsheets (XLSX,
XLS, ODS, CSV, TSV) with a cell-by-cell engine, Stage 15 presentations (PPTX, ODP). **Stage 11's
Part H2 (the live checks), Part I (the launch), the owner's phone test and the owner's NVDA test
all move to after Stage 15.** The Netlify site is connected and stays **private** until the
launch.

---

## 1. The owner's decisions of 2026-11-24, word for word

1. **New formats are built BEFORE the launch.** Stage 11's Part H2 (the live checks), Part I (the
   launch), the owner's phone test and NVDA test move to after the new formats. Netlify **IS**
   connected (diffdocs.netlify.app, built from master, set to Private): it stays private until the
   launch and is never made public before then.
2. **Order:** Stage 12 Text & Code; Stage 13 more Documents (ODT and RTF first, then DOC); Stage
   14 spreadsheets (XLSX, XLS, ODS, CSV, TSV) with a cell-by-cell engine; Stage 15 presentations
   (PPTX, ODP). Later and only maybe: EPUB, EML, MSG, XPS. NOT planned: PST, INDD, PUB, PAGES,
   KEY, NUMBERS, MOBI, AZW3.
3. **Images and Vector stay exactly as they are.**
4. The homepage gets **four cards: Documents, Text & Code, Images, Vector**. Documents and Text &
   Code each show a few formats and **"and more"**; tapping it shows the groups; tapping a group
   shows all its formats. **ONLY formats DiffDoc really compares are ever shown. Nothing marked
   "coming soon". PDF is NOT listed under word-processing.**
5. **"Paste text" is part of Stage 12:** paste old text in one box and new text in the other and
   compare without files.
6. **Prompts are not a file format:** a prompt is compared as the file type it is in.

---

## 1a. The owner's answers of 2026-11-24

The owner and the reviewer answered the seven questions of section 12 on 2026-11-24. The answers
are here **word for word**, and every part they touch has been changed.

**12.1 Pairing.** ANY two Text & Code files may be compared (.txt with .py, .md with .js).
RULE: when both files use the same reader, that reader is used; when the two files would use
DIFFERENT readers (for example .txt = the TXT reader and .py = the line reader, or .md = the
Markdown reader and .txt), BOTH files are read by the line reader.

**12.2 The unified view for code.** Exact words (option A).

**12.3 The labels for a code file.** Three new labels: "Line added", "Line removed", "Line
changed" (option A).

**12.4 The JSON and XML readers.** Lines now; the JSON path engine and the XML element engine
stay in "Later" (option A).

**12.5 The syntax colours and the licence.** The owner WANTS syntax colours but must SEE them
first. So: NO new "Code" tab (remove it from section 7 and Part E). Colours appear only
inside the existing views. Part E STARTS by making real screenshots of a real code pair (a real
.js file of at least 40 lines and a real .py file, with changes), WITHOUT colours and WITH colours
(refractor), light and dark, desktop 1400 px and phone 390 px, with the red/green change marks
visible, saved in review-shots/ and shown to the owner. Part E STOPS there until the owner picks.
If the owner says no, the code views are plain monospace with line numbers. Part E must also
measure the real bytes the colours add to the built site (build with and without, `du -b` of
apps/web/dist) and measure in a real browser that a style="..." attribute inside HTML is blocked
by the policy.

**12.6 Where "Paste text" goes on the home screen.** "Paste text instead": a small disclosure
under the two upload boxes (option A).

**12.7 The pasted text's limit and its reader.** 10 MB, read as plain text through the TXT reader
(option A).

**12.8 The whole names and the case.** Whole names ignore upper and lower case: dockerfile,
Dockerfile and DOCKERFILE all count (as the endings already do: .RST is .rst). The ending still
decides first.

**12.9 The empty line.** In a file read by the line reader, an EMPTY line that is added or removed
IS reported, as "Line added" or "Line removed", marked Minor; Ignore spacing hides it. Line numbers
stay exact.

**12.10 The site's Ignore row for code.** YES, add it now. A code result gets the same three
switches as a .txt result (Ignore spacing, Ignore capitals, Ignore punctuation). This is the ONE
apps/web change allowed: the code row in IGNORE_SWITCHES (apps/web/src/Result.tsx:216). Nothing
else in apps/web.

**12.11 A moved line.** A moved line in a file read by the line reader is labelled "Line moved" (a
fourth new label, beside "Line added", "Line removed" and "Line changed"). It keeps the move rule
of locked decision 1: Modified, the old and new places linked, never an add plus a remove. Prose
and Markdown keep "Paragraph moved" exactly as today.

**12.12 The pairing of two lines.** A line that shares less than half its words with the old line
stays "Line removed" plus "Line added" (the engine's existing Stage 3 rule, kept for code). No
engine change for this.

**12.13 The code family's limit.** The code family's limit stays 10 MB for now. Part K measures a
10 MB code pair in the real browser; then the owner decides. No limit changes in this part.
**DECIDED by 12.15 (the owner's answer of 2026-11-27): the code family's limit is 1 MB, and a pair
the pairing rule sends to the line reader is held to 1 MB on both sides.**

**12.14 The syntax colours (the owner's answer of 2026-11-27, after seeing the screenshots of
Part E1).** "Colours, all languages": a code result is drawn with syntax colours, with **every
grammar refractor 5.0.0 ships** (`refractor/all`), inside the existing views (Side by Side,
Redline, Text View; no new tab).

**12.15 The code family's limit and the colours' size rule (the owner's answer of 2026-11-27,
after the measurements of Part E3).** "12.15 Files read by the line reader are compared up to 1 MB
each (not 10 MB). The syntax colours are drawn only when BOTH files of the pair are 100 KB or
less; a bigger pair is drawn without colours, with one quiet line above the view: 'Colours are off
for files over 100 KB, so the view stays fast.'"

(100 KB means 100,000 bytes, the site's own rule; reviewer's note of 2026-11-28.)

**What it settles:** the line reader's limit is **1 MB** (`LIMITS.codeBytes`, the same byte rule as
the Markdown limit: MB means 1,000,000 bytes), and it holds on **both** sides of a pair the
pairing rule sends to the line reader (a `.txt` with a `.md`, a `.txt` with a `.py`), so a `.txt`
of 2 MB is refused against a `.md` even though a `.txt` on its own may be 10 MB. The syntax colours
are drawn only when both files are 100 KB or less; the highlighter is not even loaded above that,
and a quiet line above the view says so. Built in **Part E4** (the report: `review-shots/s12-e4.md`).

**12.16 Where the paste disclosure stays (the owner's answer of 2026-11-28, after Part F).**
"12.16 'Paste text instead' stays under the two upload boxes and above Compare Files, as built in
Part F; Compare Files moves down while the paste is open."

**What it settles:** the place of the disclosure is **the owner's decision**, word for word: it
stays where Part F put it, **under the two upload boxes and above Compare Files**, and the
Compare Files button moves down while the paste is open. Nothing in the site's code moves in this
round; the round is the two checks that read the wrong button (the report:
`review-shots/s12-f.md`, the section "Round 2").

**12.17 The homepage's panel (the owner's answer of 2026-11-29, after Part G round 2).**
"12.17 On a desktop, opening Documents or Text & Code opens one full-width panel under the whole
row of cards (layout B of Part G round 2); the four cards stay one even row. The open group's
formats have a heading with the group's name and are packed as tightly as inside a card. On a
phone, the list opens inside the card."

**What it settles:** the layout of the home screen is **the owner's decision**, word for word: on a
desktop the groups open in **one full-width panel under the whole row of cards**, and the four
cards stay one even row; the formats of the group that is open have **a heading with the group's
name** (tied to the list with `aria-labelledby`, so a screen reader says whose formats it reads)
and are **packed as tightly as inside a card** (the same 10 px gap, as a flowing line); and **on a
phone the list opens inside the card**. The width where the panel appears is the width where the
four cards sit in one row (968 px of screen: the row is a grid of columns of at least 220 px with a
16 px gap, so four columns need 928 px of the page's own width). Built in **Part G round 3**
(the report: `review-shots/s12-g.md`, the section "Round 3").

### The owner's answers of 2026-11-30 (Part H, round 2)

**12.18 The text limits.** "12.18 The text limits: only two .txt files get 10 MB; every other text
or code pair is compared up to 1 MB."

**What it settles:** the **10 MB** of `LIMITS.textBytes` is for **two plain TXT files** and for
nothing else. Every other text or code pair is held to **`LIMITS.codeBytes` (1 MB) on both sides**:
the other endings the TXT reader reads (`.text`, `.rst`, `.adoc`, `.asciidoc`, `.org`, `.tex`,
`.bib`, `.mdx`), the whole name `.cursorrules` (which has no ending), the Markdown files and the
code files. **The ending decides**, as the front desk's lookup decides: a file whose ending is
`.txt` is a TXT file, **whatever its whole name is** (`CMakeLists.txt` is a `.txt` file and keeps
the 10 MB; the review of round 3 found and fixed the first reading of this rule). **The reader
does not change**: a `.rst` pair is still read by the TXT reader. The pasted texts are two `.txt`
files, so a paste keeps the 10 MB. The refusal is the one every other size refusal uses: "This
file is 1.1 MB. DiffDoc compares files up to 1 MB." Built in **Part H round 2** (the report:
`review-shots/s12-h.md`, the section "Round 2").

**12.19 The pairing refusal.** "12.19 The pairing refusal: 'These two files can't be compared with
each other. Choose two PDF files, two Word files, two text or code files, two images, or two SVG
files.'"

**What it settles:** the refusal names **every pair the engine really compares, and no other**: two
PDF files, two Word files, two text or code files (any two of them, by the pairing rule of 12.1),
two images, or two SVG files. It never invites a PDF with a Word file, which the engine refuses
(locked decision 6; `intake.ts`'s `canPair`).

**12.20 The unsupported-format sentence.** "12.20 The unsupported-format sentence: 'It compares PDF
and Word files, text and code files, images (PNG, JPG, WEBP) and SVG files.'"

**What it settles:** the sentence every unsupported-format message carries (the `COMPARES` constant
of `messages.ts`) names the four kinds of file the site shows and the three image formats by name.
It names only what DiffDoc really compares.

**12.21 The About section's sentence.** "12.21 The About section's sentence: 'It compares PDF and
Word (DOCX) files, text and code files (plain text, Markdown, and many kinds of code, settings and
project files), images (PNG, JPG, WEBP) and SVG files.'"

**What it settles:** the About section's format sentence says the same thing as the refusal, with
the Text & Code family named in plain words.

**12.22 Pasted text over its limit.** "12.22 Pasted text over its limit: 'This text is 10.1 MB.
DiffDoc compares pasted text up to 10 MB.'"

**What it settles:** a pasted text over its limit is **a text and not a file**, so it has its own
message. The numbers come from `LIMITS` and the rounding is the one of `fileTooLarge`. A **file**
over its limit keeps saying "This file is…".

**12.23 The tagline.** "12.23 The tagline: 'Fast. Private. Works with documents, text and code,
images and SVG.'"

**What it settles:** the tagline under the "Supported formats" row names the Text & Code family
too.

**12.24 The type shown for a chosen file.** "12.24 The type shown for a chosen file: option A, the
file's own name from the catalogue's display names (Python, Dockerfile, MD; a mixed pair shows
each file's own name, for example TXT | Python), in the upload box, the File details panel and the
HTML export."

**What it settles:** the type a chosen file is shown with is **the file's own name, from the
catalogue's display names** — the option A of the sheet the owner looked at
(`review-shots/s12-h2/SHEET-types.png`). It is shown in the **upload box** (under the file's name
and size), in the **File details panel** of the result screen, and in the **HTML export** (which
prints the same panel). A mixed pair shows **each file's own name** (a `.txt` with a `.py` reads
"TXT | Python"), and a pasted pair reads "TXT" (its file is a plain TXT file). The name comes from
**the catalogue's own lookup** (the ending first, then the whole name, then the suffix), so the
rules are never written twice.

**12.25 The answer key.** "12.25 The answer key: the message of
answer-key/pairs/unsafe-02-wrong-extension/expected.json, and the generator's MSG_CANT_PAIR with
it, change to the new pairing sentence of 12.19. Only that message; nothing else in the answer key
changes."

**What it settles:** the owner's answer **12.19** changes the pairing refusal, and the answer key
holds the exact wording of every refusal, so **one** `expected.json` and **one** constant of the
generator change with it (the generator writes the same sentence, so the file and the generator
agree). **Nothing else in the answer key changes**, and the other 162 pairs stay at 0 / 0. This is
the shape of the change the owner pre-approved in Stage 11 Part B (the message of the pairs that
expected the old wording, and only the message in them).

**12.26 The display names.** "12.26 The display names: the rule of round 2 (with the same-format
fix: .text is TXT and .markdown is MD) and all 33 changes are approved. The entries that were not
sure and are not among the 33 keep the name they have today."

**What it settles:** the display-name rule is **approved**, with the reviewer's fix of 2026-11-30
(**two endings of the same format carry the same name**, so `.text` is "TXT" like `.txt` and
`.markdown` is "MD" like `.md`). **All 33 changes are approved.** The entries the reviewer was not
sure about and that are not among the 33 keep the name they have today (the table of every one of
the 156: `review-shots/s12-h2/display-names-optionA.md`).

### The owner's answers of 2026-12-01 (Part J, round 2)

**12.27 Code files with many lines: try a real fix first (a throwaway copy that draws only the
lines on the screen), measure it, then the owner decides whether to build it.**

**What it settles:** a code result with many lines is **not** a lost cause, and the answer is
**not** a new limit: the first attempt is a **real fix**, built in a throwaway copy (a
`git worktree` that is never committed to), **measured** the same way as the pairs that need it,
and **then the owner decides** whether to build it. The fix that is tried first is a
**windowed list**: the document views draw only the lines near the screen (the rows in view
plus a margin), and everything the views must keep (jumping to a change, the search's places,
the line numbers, the keyboard walk, the screen reader's names, the dark mode, the switches and
the exports) must keep working.

**12.28 A file that is one huge line: try a real fix first (a throwaway copy that compares only
the part of the line that differs, and draws a very long line shorter), measure it, then the
owner decides.**

**What it settles:** a file that is **one huge line** is not answered with a refusal either: the
first attempt is a **real fix**, built in a throwaway copy and **measured**, and **then the owner
decides**. The fix has two halves: the **engine** takes off the common start and the common end
of the two blocks before the word diff (cut back to a token boundary) and puts the result back
together, and the **views** draw a very long line **shorter, around its changes**, with one
quiet line above the view saying so. The engine half must give **exactly** the same cards as
today for every pair of the answer key and every combination of the switches.

**12.29 The two deep pairs (unsafe-43, unsafe-44) use the normal form, one level a line; they
change together with the fix of 12.27.**

**What it settles:** the two deep pairs of Part J are **not** written with ten levels a line to
make the safety check pass: **a check that fails on a real-shaped file is reported, not
reshaped**, and the files are written in the **normal form, one level a line** (20,003 and
20,004 lines). The pairs **change together with the fix of 12.27**, so the nightly never goes
red in between.

### The owner's answers of 2026-12-01 (Part J, round 3)

**12.30 The windowed list is built for big results only: above a size measured and justified in
Part J round 3, the document views draw only the lines near the screen; every smaller result is
drawn whole, exactly as today.**

**What it settles:** the windowed list of 12.27 is **not** for every result: it is for the
**big** ones only. **Above a size measured in Part J round 3** (the number is in `LIMITS`), the
document views draw only the lines near the screen; **every smaller result is drawn whole,
exactly as today**, so the browser's own Ctrl+F finds a line in a small file as it does now,
and the site's own tests are untouched.

**12.31 The engine's trim is built: before the word diff of two blocks, the common start and
end are taken off and only the middle is diffed; the cards are exactly the same.**

**What it settles:** the trim of 12.28 is **built for real**: the common start and the common
end of the two blocks are taken off before the word diff (cut back to a token boundary), only
the middle is diffed, and the two parts are put back together. **The cards are exactly the
same** as before, for every text, Markdown, code and Word pair of the answer key and every
combination of the switches (the proof is the hand-run script
`scripts/check-trim-same.mjs`).

**12.32 A very long line is drawn shorter, around its change, with one quiet line above the
view: 'This line is very long, so only the part around the change is shown.'**

**What it settles:** a file that is one huge line is **not** drawn whole: the line is drawn
**shorter, around its change**, and **one quiet line above the view** says so, word for word:
**"This line is very long, so only the part around the change is shown."** The cut is at 1,000
characters (the change and 500 characters on each side of it), cut at a token boundary, and the
number is in `LIMITS`. It applies in Side by Side, in Redline, in Text View and in the Raw
Changes values.

**12.33 The plain .txt limit: measured at 2, 3, 5 and 10 MB after the fixes of 12.30 to 12.32,
then the owner picks the size.**

**What it settles:** the limit of a plain text file (`LIMITS.textBytes`) is **not** decided by
a rule but by a **measurement**: plain `.txt` pairs at 2, 3, 5 and 10 MB, each in three shapes
(one line, many short paragraphs, many short lines), are measured **after** the fixes of 12.30
to 12.32, and **then the owner picks the size**. **No limit is changed by the measurement
itself.**

### The owner's answers of 2026-12-02 (Part J, round 4)

**12.34 The PNG export draws a very long line shorter, around its change, the way the screen
does (12.32), with the same quiet line; the JSON, HTML and PDF exports keep the whole line.**

**What it settles:** the **PNG export** draws a line longer than `LIMITS.longLineChars` shorter
✓, **around its change** ✓, **with the same cut as the screen** ✓ (the same function ✓, never a
second copy of the rules ✓), and it carries **the same quiet line** ✓. The **JSON, the HTML and
the PDF report keep the whole line** ✓ (they are the model ✓, and the model is not shortened ✓).

**12.35 The plain .txt limit is 2 MB (it replaces the 10 MB of 12.18): two .txt files are
compared up to 2 MB each, and pasted text up to 2 MB; every other text or code pair stays at 1
MB.**

**What it settles:** `LIMITS.textBytes` is **2,000,000 bytes** ✓ (it was 10,000,000 ✓, the
answer of 12.18 ✓). **Two plain TXT files** are compared up to **2 MB each** ✓, and **pasted
text** up to **2 MB** ✓ (the pasted text is a text and not a file ✓, so it has its own message
✓). **Every other text or code pair stays at 1 MB** ✓ (the code limit of 12.15 ✓ and the
Markdown limit ✓ are not changed ✓). Every message and the Known limits size line read the
number from `LIMITS` ✓, so they change by themselves ✓.

**12.36 The Known limits line for big results: 'In a very big result, only the part near the
screen is drawn, so the browser's own search (Ctrl+F) can't find lines further away. Use
DiffDoc's search box instead.'**

**What it settles:** the **Known limits** of the About section say what a very big result loses
✓: only the part near the screen is drawn ✓, so the browser's own search (Ctrl+F) cannot find
the lines further away ✓, and **DiffDoc's own search box** is the way to find them ✓. It is the
one line of the "Files and sizes" group that is about a big result (the 12.30 window).

**12.37 The window's size is 3,000 lines: a result of more than 3,000 lines is drawn as a
window; a result of 3,000 lines or fewer is drawn whole. The heaviest case, a coloured file of
3,000 lines, was measured at 641 MiB.**

**What it settles:** the size of the window of 12.30 is **3,000 lines** (`LIMITS.windowRows`): a
result of **more than 3,000 lines** is drawn as a window, and a result of **3,000 lines or
fewer** is drawn whole. The heaviest case is a **coloured** file (both files 100 KB or less, so
the syntax colours are drawn and every token of a line is a span of its own), and a coloured file
of 3,000 lines was measured at **641 MiB** — so 3,000 keeps the worst case well under the 1 GB
line.

### The owner's answers of 2026-12-03 (Part K, round 2)

**12.38 The HTML export draws a code result in the code (monospace) face, as the screen does; the
other results keep the face they have.**

**What it settles:** the HTML export's Side by Side (and the changed places it draws) of a **code
result** is drawn in the **system's own monospace font** ✓, as the screen draws it (Part E2), with
**no font file** ✓ (the export's own policy stays exactly as it is ✓). **Every other result keeps
the face it has today** ✓ (a TXT, MD, Word, PDF, image or SVG export is byte-for-byte the same as
before, apart from its date line). Built in **Part K, round 2**.

**12.39 The PDF report wraps a word too long for the page onto as many lines as it needs, so the
whole line is in the report and can be seen (12.34 keeps the whole line in the PDF).**

**What it settles:** the PDF report **breaks a word that is wider than the line** ✓ — at the
character ✓, with **nothing lost and nothing doubled** ✓ — **onto as many lines as it needs** ✓,
so the whole line is in the report **and can be seen** ✓ (it was drawn past the page's right edge
and could not be seen). The decision of 12.34 stands ✓: **the JSON, the HTML and the PDF report
keep the whole line** ✓. Built in **Part K, round 2**.

**12.40 The PNG export draws both sides of a moved card, the old place and the new place, as the
screen's Side by Side does.**

**What it settles:** the PNG export draws **the old place and the new place of a moved card** ✓,
with the screen's own words ✓ ("Moved to Line N" and "Moved from Line N", from `MESSAGES`, never
new wording ✓), the way the **screen's Side by Side** draws it ✓ (it drew one side only: the old
side when the move goes down and the new side when it goes up). Built in **Part K, round 2**.

### The owner's answers of 2026-12-04 (Part K, round 3)

**12.41 A 1 MB file that is one line gives a PDF report of 528 pages and 525,614 bytes for one
change. The owner decided: in the PDF report, a very long line is shortened around the change, in
the SAME way the screen and the PNG export shorten it. Use the same code
(apps/web/src/shortLine.ts), the same limit (LIMITS.longLineChars) and the same note, word for
word: "This line is very long, so only the part around the change is shown." Do not write a second
cutting function. Do not change the limit.
- The JSON export and the HTML export are NOT changed. They still hold the whole line.
- A line at or under LIMITS.longLineChars is not changed at all in the PDF.
- 12.39 stays as it is: a long word still breaks at the character inside the part that is shown.**

**What it settles:** the PDF report **shortens a very long line around its change** ✓, in the same
way the screen and the PNG export shorten it ✓: the **same code** ✓ (`apps/web/src/shortLine.ts`,
never a second cutting function ✓), the **same limit** ✓ (`LIMITS.longLineChars`, never changed ✓)
and the **same note, word for word** ✓ ("This line is very long, so only the part around the change
is shown." ✓). It **narrows 12.39 for the PDF report only** ✓: 12.39 (a long word breaks at the
character inside the part that is shown ✓) stays as it is ✓, and the **JSON export and the HTML
export are not changed** ✓ (they still hold the whole line ✓). A line **at or under**
`LIMITS.longLineChars` is **not changed at all** in the PDF ✓ (no cut and no note ✓). Built in
**Part K, round 3**.

### The owner's answers of 2026-12-04 (Part K, round 4)

**12.42: Yes. The shared cut (apps/web/src/shortLine.ts) also breaks inside a very long run of
letters with no boundary, at the character, around the REAL change. It shows about
LIMITS.longLineChars characters, centred on the first character where the old and the new text
differ, with an ellipsis at each cut. This applies to the screen (every view that uses shortLine.ts:
Side by Side, Redline, Text View and the Raw Changes values), to the PNG export and to the PDF
report.
- The real change: when a removed part is followed by an added part, the place is where their
texts first differ (the common prefix of the two). It is NOT the start of the token. For the
one-token pair, the "b" must be visible on every side that has it.
- The marking does not change: the parts the engine marks removed or added stay struck or
highlighted, and only their length is cut.
- A line that is cut correctly today (a cut at a token boundary that already stays near the limit)
must come out EXACTLY as today. The new rule applies only where today's cut would leave more than
about LIMITS.longLineChars characters. Prove it: the round 3 minified pair's PDF report must be the
same as round 3's (the same page count, and the same text apart from the date), and every existing
shortLine, screen and export test must pass unchanged.
- No second cutting function anywhere: the screen, the PNG and the PDF all call shortLine.ts.
LIMITS.longLineChars is not changed.
- The JSON and HTML exports are not changed: they hold the whole line.**

**What it settles:** the shared cut ✓ (`apps/web/src/shortLine.ts`) **also breaks inside a very long
run of letters with no boundary** ✓, **at the character** ✓, **around the real change** ✓ (where a
removed part and the added part after it first differ ✓ — the common prefix of the two ✓ — and
**not** the start of the token ✓). It shows **about LIMITS.longLineChars characters, centred on the
change** ✓, with **an ellipsis at each cut** ✓. It applies to **the screen** ✓ (Side by Side ✓,
Redline ✓, Text View ✓ and the Raw Changes values ✓), **to the PNG export** ✓ and **to the PDF
report** ✓. The **marking does not change** ✓ (the engine's removed and added parts stay struck or
highlighted ✓, and only their length is cut ✓). **A line that is cut correctly today comes out
exactly as today** ✓ (the new rule applies only where today's cut would leave more than about
LIMITS.longLineChars characters ✓). There is **no second cutting function** ✓ (the screen, the PNG
and the PDF all call `shortLine.ts` ✓) and **`LIMITS.longLineChars` is not changed** ✓. The **JSON
and the HTML exports are not changed** ✓ (they hold the whole line ✓). This **widens 12.32** (the
token-boundary cut ✓) **for a run with no boundary inside it** ✓. Built in **Part K, round 4**.

**12.43: The PDF report keeps the note above each change whose line is cut, as built in round 3.**

**What it settles:** the PDF report keeps **the note above each change whose line is cut** ✓, the
note of 12.41 ("This line is very long, so only the part around the change is shown." ✓), exactly as
round 3 built it ✓ — the note is **not** moved to the top of the report ✓. Built in **Part K, round
4**.

### The owner's answers of 2026-12-07 (Part K, round 5)

**12.44: A long run with no boundary on a line that has no real change to centre on (a line that
was added, removed or left unchanged) is cut at the character after the first
LIMITS.longLineChars characters, with an ellipsis and the same note. This holds on the screen
(every view and the Raw Changes values), in the PNG export and in the PDF report. The JSON and
HTML exports are not changed.
- Lines that round 4 already cuts come out EXACTLY as in round 4. Lines that today's token cut
already shortens come out EXACTLY as today.
- Still one place for the rules: shortLine.ts. No second cutting function. LIMITS.longLineChars is
not changed.**

**What it settles:** a long run with no boundary inside it, on a line that has **no real change to
centre on** (a line that was **added**, **removed** or **left unchanged**), is **cut at the character
after the first `LIMITS.longLineChars` characters of the run** ✓, with **an ellipsis** ✓ and **the
same note** ✓ ("This line is very long, so only the part around the change is shown." ✓). It holds
on **the screen** ✓ (every view: Side by Side ✓, Redline ✓, Text View ✓, and the Raw Changes
values ✓), in **the PNG export** ✓ and in **the PDF report** ✓. The **JSON and HTML exports are not
changed** ✓ (they hold the whole line ✓). **Lines that round 4 already cuts come out exactly as in
round 4** ✓, and **lines that today's token cut already shortens come out exactly as today** ✓.
There is **one place for the rules** ✓ (`apps/web/src/shortLine.ts`), **no second cutting function**
✓, and **`LIMITS.longLineChars` is not changed** ✓. This **widens 12.42** (the cut at the character
around the real change ✓) **for a line with no real change to centre on** ✓. Built in **Part K,
round 5**.

---

## 2. What exists today (checked in the code on 2026-11-24)

| What Stage 12 needs | What exists | Where |
| --- | --- | --- |
| The one entry point of a comparison | `compareFiles(oldFile, newFile, options, hooks)` | `packages/engine/src/compare.ts:443` |
| The plain-text reader | `readTxt`: decode, split on `\n`, a paragraph is a run of non-blank lines | `packages/engine/src/readers/txt/read.ts:16` |
| The line-ending rule | CRLF and CR become `\n`; a byte order mark is dropped | `packages/engine/src/readers/txt/read.ts:13` |
| The Markdown reader | CommonMark via `mdast-util-from-markdown`; a nesting limit of 256 | `packages/engine/src/readers/md/read.ts:39`, `:44` |
| The front desk | the size check first, then the type, then the pairing | `packages/engine/src/intake/intake.ts:70`, `:163` |
| The type from the bytes | the signature of each binary format, then the ending for text | `packages/engine/src/intake/detect.ts:32` |
| The text-byte check | a NUL byte in the first 8 KB means "not text" | `packages/engine/src/intake/detect.ts:44` |
| The endings a name may carry | `EXTENSIONS` (8 formats, 10 endings) | `packages/engine/src/intake/intake.ts:28` |
| The pairing rule | raster with raster, otherwise the same format | `packages/engine/src/intake/intake.ts:34` |
| The limits | one file: `LIMITS` | `packages/engine/src/model/limits.ts:4` |
| The wording | `MESSAGES` (the "it compares" sentence, the limits line, the refusals) | `packages/engine/src/model/messages.ts:11`, `:101`, `:130` |
| The change labels | `CATALOGUE`: a label's type, its content types and its locations | `packages/engine/src/model/catalogue.ts:37` |
| The home screen's format cards | three cards (Documents, Images, Vector) | `apps/web/src/Home.tsx:27` |
| The security policy | one text in the meta tag and in the HTTP header | `apps/web/csp.ts:10`, `apps/web/public/_headers:2` |
| The CI check | `check.yml`: install, the two fetches, `npm run check` | `.github/workflows/check.yml:24` |
| The privacy proof | every request of a comparison and of the exports is watched | `tools/browser-checks/privacy.mjs:1` |
| The answer key | 167 pairs, 163 scored, 0 missed changes and 0 false alarms | `answer-key/scored.json`, `answer-key/README.md` |

---

## 3. (a) What today's text engine does

Every fact below is from the code (file:line) **and** from a real run of the engine on real files
(probe table at the end of this section). The entry point is the one the engine's own tests use:
`compareFiles` (`packages/engine/src/compare.ts:443`), called exactly as
`packages/engine/src/compare/txt-golden.test.ts:94` calls it.

| Question | The answer | The code | The probe |
| --- | --- | --- | --- |
| Does it keep blank lines? | **No.** A blank line ends a paragraph and is not kept: `lines.forEach` flushes the paragraph when `line.trim() === ''`. The blank line itself is gone from the model. | `packages/engine/src/readers/txt/read.ts:31` | probe 1 |
| Does it keep leading spaces? | **Yes.** The line is taken as it is; the spaces are part of the paragraph's text. | `packages/engine/src/readers/txt/read.ts:17`, `:22` | probe 2 |
| Does it keep tabs? | **Yes.** Same as the spaces: a tab is part of the text. | `packages/engine/src/readers/txt/read.ts:22` | probe 3 |
| Does it keep trailing spaces? | **Yes.** Same. | `packages/engine/src/readers/txt/read.ts:22` | probe 4 |
| Are CRLF and LF the same? | **Yes.** `\r\n` and `\r` become `\n` before anything else. Two files that differ only in the line endings give **no changes** and the verdict "No differences found." | `packages/engine/src/readers/txt/read.ts:13` | probe 5 |
| Does a missing final newline matter? | **No.** The last empty line is a blank line, so it ends the last paragraph and changes nothing. | `packages/engine/src/readers/txt/read.ts:17`, `:31` | probe 6 |
| Is a change of indentation a change card? | **Yes, one card** ("Text changed", **Minor**), and the word list names the spaces: removed "  ", added "    ". With **Ignore spacing** on, the card is gone (0 cards, "No differences found."). | `packages/engine/src/compare/options.ts:57` (the switch), `packages/engine/src/compare/options.ts:74` (Minor), `packages/engine/src/compare/words.ts:10` (the tokens) | probe 2, probe 3, probe 4 |
| Is a change of one blank line a change card? | **Yes, and it is two cards**: "Paragraph added" (Major) and "Text changed" (Major). The reason: in a plain text file a paragraph is a run of non-blank lines, so a blank line **splits one paragraph into two**; the first half is new and the second half is the old paragraph with its first half taken away (the two are the same paragraph because they share at least half their words). | `packages/engine/src/readers/txt/read.ts:30`-`:33`, `packages/engine/src/compare/text.ts:57` (the half-words rule), `packages/engine/src/compare/text.ts:550` (the card) | probe 1 |
| Is a changed word in a code file found? | Yes, **when the file is read as text**. A 15-line JavaScript file with one word changed gives **one "Text changed" card (Major)** at "Line 11" — but the card's old and new values are the **whole paragraph** (two lines), because the reader makes a paragraph of every run of non-blank lines. The same file named `.js` is **refused today**: "DiffDoc doesn't support .js files." | `packages/engine/src/intake/detect.ts:52`-`:57`, `packages/engine/src/readers/txt/read.ts:30` | probe 7 |
| **Does the card point at the line the word is on? (a finding of today's engine)** | **No.** In probe 7 the changed word is on **line 12** (`export const greeting = 'Hello';`) and the card says **"Line 11"**, because the location is the **paragraph's** first line and the paragraph runs from line 11 to line 12. The card's old and new values carry both lines, so the words are there, but the line number is the paragraph's, not the change's. **Stage 12's line reader must point at the exact line** (one block per line), and **Part D's test says so**: a change on line 12 of a file must say "Line 12". | `packages/engine/src/readers/txt/read.ts:17` (the paragraph's place is the line it starts on), `packages/engine/src/compare/text.ts:169`-`:175` (the location of a block) | probe 7 |
| Is a binary file named `.py` refused? | Yes: "DiffDoc doesn't support .py files." (the ending is not one of the eight, so the file is refused before its bytes are read as text). A binary file named `.txt` is refused as **damaged**: "This file is damaged and couldn't be opened." | `packages/engine/src/intake/intake.ts:57`-`:62`, `packages/engine/src/intake/detect.ts:44` | probes 8 and 8b |

### The probe table

The probes were run on the development machine on 2026-11-24, in `/tmp/s12-probe` (outside the
repository, deleted at the end). The runner was `/tmp/s12-probe/run.mjs`, which imports the
engine's own entry point and calls it exactly as the TXT golden test does.

| Probe | The pair | The bytes (od -c) | The raw result | What it proves |
| --- | --- | --- | --- | --- |
| 1 | `p1-old.txt` / `p1-new.txt`: one blank line added between two lines | old: `A l p h a   l i n e   o n e . \n B e t a   l i n e   t w o . \n`; new: `A l p h a   l i n e   o n e . \n \n B e t a ...` | `cards: 2` — `[Added] Paragraph added (Major) @ line 1` (new: "Alpha line one."), `[Modified] Text changed (Major) @ line 3` (old: "Alpha line one.\nBeta line two." / new: "Beta line two."); `notices: []`. With Ignore spacing: the same two cards. | A blank line is **not** kept; it splits the paragraph and gives two cards. |
| 2 | `p2-old.txt` / `p2-new.txt`: 2 spaces of indentation -> 4 spaces | old: `  a l p h a   f i r s t \n`; new: `    a l p h a   f i r s t \n` | `cards: 1` — `[Modified] Text changed (Minor) @ line 1`; words: removed "  ", added "    ", same "alpha first". With Ignore spacing: `cards: 0`, "No differences found." | The indentation **is** kept and **is** a change card (Minor); the switch hides it. |
| 3 | `p3-old.txt` / `p3-new.txt`: a tab -> four spaces | old: `\t a l p h a   f i r s t \n`; new: `    a l p h a   f i r s t \n` | `cards: 1` — `[Modified] Text changed (Minor) @ line 1`; words: removed "\t", added "    ". With Ignore spacing: `cards: 0`. | A tab is kept and is a change (Minor). |
| 4 | `p4-old.txt` / `p4-new.txt`: two trailing spaces added | old: `a l p h a   f i r s t \n`; new: `a l p h a   f i r s t     \n` | `cards: 1` — `[Modified] Text changed (Minor) @ line 1`; words: same "alpha first", added "  ". With Ignore spacing: `cards: 0`. | The trailing spaces are kept and are a change (Minor). |
| 5 | `p5-old.txt` / `p5-new.txt`: LF -> CRLF | old: `... o n e . \n B e t a ...`; new: `... o n e . \r \n B e t a ...` | `cards: 0`, `notices: ["No differences found."]` | The line endings make no change. |
| 6 | `p6-old.txt` / `p6-new.txt`: the final newline removed | old: `... t w o . \n`; new: `... t w o .` | `cards: 0`, `notices: ["No differences found."]` | The missing final newline makes no change. |
| 7 | `p7-old.js` / `p7-new.js`: a real 15-line JavaScript file, one word changed (`'Hello'` -> `'Goodbye'`, **line 12**) | `p7-old.js`: 15 lines, `e x p o r t   c o n s t   g r e e t i n g   =   ' H e l l o ' ;` | Named `.js`: **refused** — "DiffDoc doesn't support .js files. It compares PDF, DOCX, TXT, MD, PNG, JPG, WEBP and SVG." (file: old). The same bytes named `.txt`: `cards: 1` — `[Modified] Text changed (Major) @ line 11`, old "// The default greeting.\nexport const greeting = 'Hello';" / new "... 'Goodbye';", words: same, removed "Hello", added "Goodbye", same "';". | A code file is refused today; read as text it gives **one card for the whole paragraph** (two lines), not one for the line. **The card says "Line 11" while the changed word is on line 12**: the location is the paragraph's first line. |
| 8 | `fake.py` / `fake.py`: 2,000 random bytes named `.py` | `177 037 304   Y   3   t   5   ! 037 \r 261   r 336 ...` | **refused** — "DiffDoc doesn't support .py files. ..." (file: old) | A binary file with a code ending is refused (today: as an unsupported ending). |
| 8b | `fake.txt` / `fake.txt`: the same 2,000 bytes named `.txt` | the same bytes | **refused** — "This file is damaged and couldn't be opened." (file: old) | A binary file named `.txt` is refused as damaged (the byte check). |
| 9 | `code.py` / `code.py`: a real Python file named `.py` | `d e f   a d d ( a ,   b ) : \n     r e t u r n   a   +   b \n` | **refused** — "DiffDoc doesn't support .py files. ..." (file: old) | A real text file with an unknown ending is refused today. |

### What this means for Stage 12

- The **plain-text path keeps its behaviour**. The prose path (the TXT reader) is protected by
  `packages/engine/src/compare/txt-golden.json` (a protected file): it may not change.
- The **code path needs its own reader**. Today a paragraph is a run of non-blank lines, so a
  code file is one paragraph and one change is the whole file. Stage 12's line reader makes **one
  block per line**, so a change is one line and the location is its line number.
- **The line number must be the changed line, not the paragraph's first line.** Today's engine
  says "Line 11" for a word on line 12 (the finding above). The line reader fixes it, and
  **Part D's test says so**.
- The **line endings and the final newline are already handled**; nothing in Stage 12 changes
  them (SPEC "Stage 3 decisions" 10 and 11).
- The **indentation, the tabs and the trailing spaces are changes today** (Minor). For code that
  is right (an indentation change is a real change in a program), and the Ignore spacing switch
  hides it, as it does everywhere else.

---

## 4. (b) The catalogue

Every ending and every name below is in **exactly one** place: the recognition table in
`packages/engine/src/intake/` (a new file, `packages/engine/src/intake/codeFormats.ts`), which
gives each ending its reader and its group. **No ending is written twice.**

The three classes:

- **(1) As it is today.** The ending is already accepted by the front desk and read by an
  existing reader. **No change to the reader, no change to the cards.**
- **(2) A small change: recognised by its ending, read by an existing reader.** The front desk
  learns the ending; the file is then read by the reader that already exists (the TXT reader).
  **The TXT reader is used only for the prose endings it is right for** (the paragraphs of a
  prose file are separated by blank lines). **No ending is ever sent to the TXT reader as a
  stop-gap** while its own reader is built (Part C's done-when).
- **(3) Its own reader.** The file needs a reader of its own. **Stage 12 builds one new reader:
  the line reader** (`packages/engine/src/readers/code/read.ts`), which makes one block per line.
  A JSON reader (one card per value, with its path) and an XML reader (one card per element) are
  **not** built in Stage 12; they are in the "later, maybe" list of the ROADMAP (question 12.4).

### Group 1: Plain text and writing

(The six groups are the **home page's** groups, not reader groups: a file's reader comes from
its ending's row below.)

| Ending | Class | Reader | Note |
| --- | --- | --- | --- |
| `txt` | (1) | the TXT reader | as it is today; the golden file holds it |
| `text` | (2) | the TXT reader | the same as `.txt` |
| `log` | (3) | the line reader | a log has no blank lines, so the paragraph rule would make one paragraph of the whole file |
| `out` | (3) | the line reader | a program's output |
| `err` | (3) | the line reader | a program's error output |
| `rst` | (2) | the TXT reader | reStructuredText's paragraphs are separated by blank lines |
| `adoc` | (2) | the TXT reader | AsciiDoc |
| `asciidoc` | (2) | the TXT reader | AsciiDoc, the long ending |
| `org` | (2) | the TXT reader | Org mode |
| `tex` | (2) | the TXT reader | LaTeX's paragraphs are separated by blank lines |
| `bib` | (2) | the TXT reader | BibTeX |
| `diff` | (3) | the line reader | a patch's context lines and its changed lines are one line each |
| `patch` | (3) | the line reader | the same |

### Group 2: Markdown, prompts and instructions

| Ending or name | Class | Reader | Note |
| --- | --- | --- | --- |
| `md` | (1) | the Markdown reader | as it is today |
| `markdown` | (1) | the Markdown reader | as it is today |
| `mdx` | (2) | the TXT reader | **read as plain text, not as Markdown**: an MDX file holds JSX, which the CommonMark parser would take for raw HTML. The task's list says the same. |
| `CLAUDE.md` | (1) | the Markdown reader | the ending `.md` decides; the full name needs no rule of its own |
| `AGENTS.md` | (1) | the Markdown reader | the ending decides |
| `GEMINI.md` | (1) | the Markdown reader | the ending decides |
| `README.md` | (1) | the Markdown reader | the ending decides |
| `CONTRIBUTING.md` | (1) | the Markdown reader | the ending decides |
| `*.prompt.md` | (1) | the Markdown reader | the ending decides (the owner's decision 6: a prompt is compared as the file type it is in) |
| `*.instructions.md` | (1) | the Markdown reader | the ending decides |
| `.cursorrules` | (2) | the TXT reader | a whole name with no ending; plain text |
| `*.rules` | (3) | the line reader | **recognised by its ending `.rules`**, not by a whole name: the ending is the rule, and the file before it can be any name |

### Group 3: Programming

All of these are **(3): the line reader**. One block per line, so a change names the line.

| Ending | Note | Ending | Note | Ending | Note |
| --- | --- | --- | --- | --- | --- |
| `js` | JavaScript | `ts` | TypeScript | `mts` | TypeScript, ES modules |
| `mjs` | JavaScript, ES modules | `cts` | TypeScript, CommonJS | `jsx` | JavaScript with JSX |
| `cjs` | JavaScript, CommonJS | `tsx` | TypeScript with JSX | `py` | Python |
| `pyw` | Python, Windows | `java` | Java | `c` | C |
| `h` | C header | `cpp` | C++ | `cc` | C++ |
| `cxx` | C++ | `hpp` | C++ header | `hh` | C++ header |
| `hxx` | C++ header | `cs` | C# | `go` | Go |
| `rs` | Rust | `php` | PHP | `rb` | Ruby |
| `swift` | Swift | `kt` | Kotlin | `kts` | Kotlin script |
| `dart` | Dart | `r` | R | `jl` | Julia |
| `scala` | Scala | `lua` | Lua | `pl` | Perl |
| `pm` | Perl module | `m` | **Objective-C** (see below) | `mm` | Objective-C++ |
| `vb` | Visual Basic | `fs` | F# | `fsi` | **F# signature file** |
| `fsx` | F# script | `ex` | Elixir | `exs` | Elixir script |
| `erl` | Erlang | `hrl` | Erlang header | `hs` | Haskell |
| `lhs` | Haskell, Literate | `clj` | Clojure | `cljs` | ClojureScript |
| `cljc` | **Clojure code shared by Clojure and ClojureScript** | `sol` | Solidity | `move` | Move |
| `f` | Fortran | `for` | Fortran (fixed form) | `f90` | Fortran |
| `f95` | Fortran | `wat` | WebAssembly text | `asm` | Assembly |
| `s` | **assembly** (see below) | `sql` | **SQL** (see below) | | |

**`.m` is called Objective-C in the catalogue**, and the site never says "MATLAB". The ending is
used by two languages; both are read as text, so nothing is lost by naming one. **`.s` is called
assembly**: it is used by assembly (the GNU assembler, the ARM assembler) and by a few other
tools; it is read as text like everything else.

**`R` is `r`**: the endings are matched in lower case (`extensionOf` lowercases the name,
`packages/engine/src/intake/detect.ts:18`), so `R` is `r`, `PY` is `py`, `M` is `m` and `F` is
`f`: the endings above are the only ones there are.

**The short endings (`.s`, `.f`, `.m`) depend on the text-byte check.** A file named `foo.s` is
only read when its bytes really are text: the front desk looks at the first 8 KB and a NUL byte
means the file is not text (`packages/engine/src/intake/detect.ts:44`). A binary file with one of
these endings is then refused as **damaged** ("This file is damaged and couldn't be opened."),
because the ending is one DiffDoc supports but the bytes are not that kind of file (the rule of
SPEC "Stage 3 decisions" 27, measured by probe 8b).

**SQL and XML each appear once.** `sql` is in **Programming** (it is a language, and it is in
Programming in the task's list) and **not** in the data group. `xml` is in **Web and markup** (it
is a markup language) and **not** in the data group. The data group's YAML, TOML, INI and friends
cover the settings files.

### Group 4: Web and markup

| Ending | Class | Reader | Note |
| --- | --- | --- | --- |
| `html` | (3) | the line reader | **read line by line, never parsed and never drawn**: the site must never run or draw HTML (PRV-7, `packages/engine/src/readers/md/read.ts:19`). Reading HTML by paragraphs would give **one card for a whole block** (probe 7 proves it), so HTML is read by the line reader. |
| `htm` | (3) | the line reader | the same |
| `xhtml` | (3) | the line reader | XML is well-formed, but Stage 12 does not add an XML reader (question 12.4) |
| `xml` | (3) | the line reader | the same |
| `xsl` | (3) | the line reader | the same |
| `xslt` | (3) | the line reader | the same |
| `xsd` | (3) | the line reader | the same |
| `css` | (3) | the line reader | a declaration is one line |
| `scss` | (3) | the line reader | the same |
| `sass` | (3) | the line reader | the same |
| `less` | (3) | the line reader | the same |
| `vue` | (3) | the line reader | |
| `svelte` | (3) | the line reader | |
| `astro` | (3) | the line reader | |
| `hbs` | (3) | the line reader | |
| `handlebars` | (3) | the line reader | |
| `ejs` | (3) | the line reader | |
| `twig` | (3) | the line reader | |
| `liquid` | (3) | the line reader | |
| `j2` | (3) | the line reader | Jinja, the short ending |
| `jinja` | (3) | the line reader | |
| `jinja2` | (3) | the line reader | |

### Group 5: Data, settings and API

| Ending | Class | Reader | Note |
| --- | --- | --- | --- |
| `json` | (3) | the line reader | a JSON reader (one card per value, with its path) is **not** in Stage 12 (question 12.4) |
| `jsonc` | (3) | the line reader | JSON with comments |
| `json5` | (3) | the line reader | |
| `jsonl` | (3) | the line reader | one JSON value a line |
| `ndjson` | (3) | the line reader | the same |
| `yaml` | (3) | the line reader | |
| `yml` | (3) | the line reader | |
| `toml` | (3) | the line reader | |
| `ini` | (3) | the line reader | |
| `cfg` | (3) | the line reader | |
| `conf` | (3) | the line reader | |
| `env` | (3) | the line reader | |
| `properties` | (3) | the line reader | |
| `graphql` | (3) | the line reader | |
| `gql` | (3) | the line reader | |
| `proto` | (3) | the line reader | |
| `tf` | (3) | the line reader | Terraform |
| `tfvars` | (3) | the line reader | |
| `hcl` | (3) | the line reader | |
| `http` | (3) | the line reader | |

**OpenAPI and JSON Schema files are covered**: an OpenAPI file is `.yaml` or `.yml` (or `.json`)
and a JSON Schema file is `.json` (or `.yaml`/`.yml`). They are in the table above.

### Group 6: Shell and project files

| Ending or name | Class | Reader | Note |
| --- | --- | --- | --- |
| `sh` | (3) | the line reader | |
| `bash` | (3) | the line reader | |
| `zsh` | (3) | the line reader | |
| `fish` | (3) | the line reader | |
| `ps1` | (3) | the line reader | PowerShell |
| `psm1` | (3) | the line reader | a PowerShell module |
| `bat` | (3) | the line reader | a Windows batch file |
| `cmd` | (3) | the line reader | a Windows batch file |
| `Dockerfile` | (3) | the line reader | a whole name with no ending |
| `Makefile` | (3) | the line reader | a whole name with no ending |
| `CMakeLists.txt` | (1) | the TXT reader | **its ending is `.txt`**, so the TXT reader reads it today; the name only adds it to the catalogue and to the site's list. **The ending wins**: the name never overrides an ending. |
| `.gitignore` | (3) | the line reader | a whole name with no ending |
| `.gitattributes` | (3) | the line reader | |
| `.editorconfig` | (3) | the line reader | |
| `.dockerignore` | (3) | the line reader | |
| `.npmrc` | (3) | the line reader | |
| `.eslintrc` | (3) | the line reader | and its JSON form (`.eslintrc.json`) and its JavaScript form (`.eslintrc.js`) |
| `.prettierrc` | (3) | the line reader | and its JSON, YAML, JavaScript and TypeScript forms |
| `.env` | (3) | the line reader | |
| `.env.example` | (3) | the line reader | |
| `package.json` | (3) | the line reader | the ending `.json` decides; the name is only in the catalogue |
| `pyproject.toml` | (3) | the line reader | the ending `.toml` decides |
| `Cargo.toml` | (3) | the line reader | the ending decides |
| `go.mod` | (3) | the line reader | |
| `go.sum` | (3) | the line reader | |
| `package-lock.json` | (3) | the line reader | the ending decides |
| `yarn.lock` | (3) | the line reader | |
| `pnpm-lock.yaml` | (3) | the line reader | the ending decides |
| `Cargo.lock` | (3) | the line reader | |
| `Gemfile.lock` | (3) | the line reader | |

**The rule of the name against the ending.** The front desk looks at the **ending first** and at
the **whole name second**: a file is read by the ending's reader when it has a known ending, and
by the name's reader when it has no ending (or an ending that is not known). So `CMakeLists.txt`
is a `.txt` file (the TXT reader) and `package.json` is a `.json` file (the line reader). **A name
never overrides an ending.** The names in the table are there so that the site's list of formats
and the catalogue are complete, and so that a whole name with **no** ending (`.gitignore`,
`Dockerfile`, `Makefile`) is recognised.

**CSV and TSV are not in Stage 12** (they are Stage 14, with the cell-by-cell engine). **SVG stays
in Vector** and is not touched.

---

## 5. (c) How a file is recognised

### Today

1. The size is checked first: a file over 50 MB is refused before any of its bytes are read
   (`packages/engine/src/intake/intake.ts:73`).
2. The type comes from the **bytes**: the signature of PDF, PNG, JPG, WEBP, a zip (Word), and the
   SVG's own `<svg` (`packages/engine/src/intake/detect.ts:32`-`:51`).
3. A file that is not one of those is **text** only if its first 8 KB hold no NUL byte
   (`packages/engine/src/intake/detect.ts:44`), and then **the name decides**: only `.txt`, `.md`
   and `.markdown` count (`:52`-`:57`). **Every other ending is refused today** — measured by
   probes 7, 8 and 9: "DiffDoc doesn't support .js files.", "DiffDoc doesn't support .py files."
4. The two files must pair: raster with raster, otherwise the same format
   (`packages/engine/src/intake/intake.ts:34`-`:37`). The refusal says: "These two files can't be
   compared with each other. Choose two documents of the same type, two images, or two SVG
   files."

### In Stage 12

1. The size check stays first, and the **Text & Code limit** (10 MB) is checked from the head
   bytes alone, as the text limit is today (`packages/engine/src/intake/intake.ts:76`-`:77`).
2. The binary signatures stay as they are. **Images and Vector stay exactly as they are** (the
   owner's decision 3).
3. The **text-byte check stays**: a NUL byte in the first 8 KB means the file is not text. A file
   whose ending is one of ours but whose bytes are binary is **damaged**, not "unsupported"
   (measured by probe 8b: "This file is damaged and couldn't be opened.").
4. The **ending table** (`packages/engine/src/intake/codeFormats.ts`, new) gives every ending its
   reader and its group. The **name table** gives the whole names with no ending. Each ending and
   each name is in **exactly one** place.
5. **The pairing rule (the owner's answer of 2026-11-24, question 12.1).** Today's rule is "the
   same format" (locked decision 6). **Stage 12's rule, word for word:**

   > **ANY two Text & Code files may be compared (.txt with .py, .md with .js). RULE: when both
   > files use the same reader, that reader is used; when the two files would use DIFFERENT
   > readers (for example .txt = the TXT reader and .py = the line reader, or .md = the Markdown
   > reader and .txt), BOTH files are read by the line reader.**

   What that means in practice:

   | The two files | The reader used for both |
   | --- | --- |
   | `.txt` and `.py` | the **line reader** for both (the TXT reader and the line reader are different readers) |
   | `.md` and `.txt` | the **line reader** for both (the Markdown reader and the TXT reader are different readers) |
   | `.json` and `.txt` | the **line reader** for both |
   | `.py` and `.js` | the **line reader** for both (the same reader) |
   | `.txt` and `.rst` | the **TXT reader** for both (the same reader) |
   | `.md` and `.markdown` | the **Markdown reader** for both (the same reader) |

   The reason: they are all read into the same shared language and compared by the same comparer,
   so refusing them would be arbitrary; and the file's words are what the user is comparing.
   **This changes locked decision 6 and needs a SPEC decision** (Part L), and the message "These
   two files can't be compared with each other..." is reworded.
6. **The "it compares" sentence** (`packages/engine/src/model/messages.ts:11`) is reworded to name
   the new formats, and so is the About section's sentence (`:460`) and the refusal's wording.

---

## 6. (d) Nothing is ever run

**The rule.** A file of code, a script, a setting or a prompt is **read as text and nothing else**.
It is never executed, never evaluated, never imported and never drawn as markup.

**The proof from the code (measured on 2026-11-24):**

```
$ grep -rn "\beval(\|new Function\|innerHTML\|dangerouslySetInnerHTML\|child_process\|execSync" \
    packages/engine/src apps/web/src --include=*.ts --include=*.tsx | grep -v "\.test\."
(no matches)
```

- The plain-text reader is a decoder and a splitter: `new TextDecoder('utf-8').decode(bytes)`
  and `split('\n')` (`packages/engine/src/readers/txt/read.ts:12`-`:17`). Nothing else.
- The Markdown reader calls `fromMarkdown`, a parser. **Raw HTML is never run or drawn as HTML**
  (PRV-7): the file's raw HTML is kept as source text (`packages/engine/src/readers/md/read.ts:19`-`:20`,
  `:62`).
- The **security policy forbids it in the browser too**: `script-src 'self' 'wasm-unsafe-eval'`
  (`apps/web/csp.ts:15`) allows WebAssembly and nothing else; `eval` and `new Function` stay
  blocked. The policy is sent as an HTTP header by the host (`apps/web/public/_headers:2`) and as
  a meta tag in the built page (`apps/web/vite.config.ts:14`-`:16`).
- The **HTML export** carries its own strict policy, `default-src 'none'; img-src data:; style-src
  'unsafe-inline'` (`apps/web/src/export/html.ts:33`): the exported file runs no script at all.
- The new line reader will be the same kind of code: decode, split, one block per line.

**How Stage 12 proves it:**

1. A **hostile pair with a script in it**: `unsafe-45-script-file` — a `.sh` file whose content
   is **harmless**. It holds **no deleting and no changing command at all**: the only thing it
   would do if it were ever run is **create a marker file with a unique name**, for example
   `touch /tmp/diffdoc-was-run-<a unique name>`. The answer key runs it as **text**; the expected
   cards are the text changes and the answer key run finishes normally. **The test then proves
   the marker file does NOT exist after the comparison** (the test looks for it by name and fails
   if it is there). **If anything ever ran a compared file, the marker file would appear and the
   test would fail** — that is the proof, and it costs nothing and touches nothing.
2. **A binary file named `.py`** (`unsafe-41-binary-named-py`): refused, never decoded as text.
3. **A huge single line** (a 5 MB file with no newline in it): the line reader must not hang or
   blow the memory; the pair is refused or read within a measured time (Part J).
4. **Deep nesting in JSON and XML**: with the line reader there is no recursion at all, so a
   10,000-level nested JSON is read like any other file. The pair is in the safety suite.
5. The **safety check** (`tools/browser-checks/safety.mjs`) and the **stress suite**
   (`tools/stress/run.mjs`) run the new pairs, and the privacy check watches every request.

---

## 7. (e) The views

### Line numbers

The line numbers are already there: the location of a change is "Line N" (SPEC section 5) and
every block in the document views shows the line it starts on (SPEC "Stage 3 decisions" 22). With
the **line reader**, every line of a code file is a block, so the views show **every line with
its number** — the gutter of the Text View and the Side by Side view.

### The unified view against today's Redline

Today's **Redline** is already the unified view: the new file's text with the changed words
marked (the old words struck through in red, the new words highlighted in green), one column
(`apps/web/src/Result.tsx:593`, the `Redline` component; `apps/web/src/Result.tsx:417`, one
paragraph drawn with every word in place). The **Text View** is the new file's wording in one
column in a plain monospace face, with the line numbers in the gutter (SPEC decision 176).

For a code file the plan is now settled (**the owner's answer of 2026-11-24, question 12.2:
exact words, option A**): **the same two views, drawn in a monospace face with the line
numbers**, and the changed words inside the changed line marked as they are everywhere else (the
engine already names the exact words, DOC-2). **There is no git-style whole-line diff, and no
new "Code" tab**: the colours go inside the views that already exist.

### Syntax colours

**The library: `refractor`** (the Prism highlighter, ESM, one language at a time).

| | measured on 2026-11-24 |
| --- | --- |
| `npm view refractor version` | `5.0.0` |
| `npm view refractor dist.unpackedSize` | `1,095,478` bytes (the whole package; Vite keeps only the languages that are imported) |
| `npm view refractor license` | `MIT` |
| the others measured the same way | `lowlight` 3.3.0, 59,626 bytes, MIT (its dependency `highlight.js` is 5,503,982 bytes, BSD-3-Clause); `highlight.js` 11.12.0, 5,503,982 bytes, BSD-3-Clause; `shiki` 4.6.0, 601,994 bytes, MIT; `prismjs` 1.30.0, 2,052,735 bytes, MIT |

**Does it fit the security policy?** The policy is one text, in `apps/web/csp.ts:10`-`:22`, quoted
line by line:

| The policy line | What it allows | The highlighter |
| --- | --- | --- |
| `:11` `default-src 'self'` | only our own origin | the library is **bundled** into our own JavaScript; its theme is **our own stylesheet**. Nothing is fetched from a CDN (PRV-2). A colour may **not** be written as a `style="..."` attribute inside an HTML string: the policy has no `style-src`, so `style-src-attr` falls back to `default-src 'self'` and an inline style attribute in parsed HTML is blocked. The colours are therefore **class names** (`.tok-keyword`), and the theme is in `apps/web/src/styles.css`. |
| `:15` `script-src 'self' 'wasm-unsafe-eval'` | our own scripts and WebAssembly; **no `eval`, no `new Function`** | Prism (and therefore `refractor`) uses neither. `shiki`'s WebAssembly engine would be allowed by `'wasm-unsafe-eval'`, but its grammar bundle is much bigger; `shiki` is the alternative, not the plan. |
| `:16` `img-src 'self' data: blob:` | our own images and the data and blob URLs | a highlighter makes no image |
| `:17` `connect-src 'self'` | only our own origin | the highlighter **fetches nothing**: the grammars are bundled, not downloaded |
| `:19` `object-src 'none'`, `:20` `base-uri 'self'`, `:21` `form-action 'none'` | | nothing to do with it |

The site's own React style properties are set through the CSSOM, not through an HTML attribute, so
they do not violate the policy (the browser checks report `violations: []` on the pages that draw
them: `review-shots/s8c2.md:169`). **NOT MEASURED in this session:** no browser is available here
(no Playwright package), so the claim that a `style="..."` attribute inside an HTML string is
blocked by this policy is not measured by me; Part E measures it in the browser.

**The colours never change a result.** The highlighter lives in `apps/web`, never in
`packages/engine`: the engine sends the cards and the words, and the screen draws them. The
**exports** may carry the colours later; they do not have to.

**The owner must see the colours before the plan uses them** (the owner's answer of 2026-11-24,
question 12.5). So Part E **starts** with the real screenshots and **stops** there until the
owner picks:

1. **The real pair:** a real `.js` file of **at least 40 lines** and a real `.py` file, each with
   changes.
2. **The screenshots:** the same pair **WITHOUT colours** and **WITH colours** (`refractor`),
   **in the light scheme and in the dark one**, **on a desktop of 1400 px and on a phone of
   390 px**, **with the red and green change marks visible**, saved in `review-shots/` and shown
   to the owner.
3. **Two measurements:**
   - **the real bytes the colours add to the built site**: the site is built with and without the
     highlighter, and `du -b` of `apps/web/dist` gives the two numbers.
   - **in a real browser**: that a `style="..."` attribute inside HTML is **blocked** by the
     policy. (The rule of the policy says so; the browser proves it.)
4. **Then the owner picks.** If the owner says no, the code views are **plain monospace with line
   numbers** and there is no highlighter at all.

**The licence must be served.** The site's practice (SPEC decisions 131, 159, 183) is that every
tool it ships has its licence beside it in the built site, and the Privacy section lists it
(`MESSAGES.loadedTools`, `packages/engine/src/model/messages.ts:476`). A bundled library's licence
file goes into `apps/web/public/` and is served from our own origin, and it is named in the
Privacy section.

### The views of a Text & Code result

| View | What it shows | Today |
| --- | --- | --- |
| Side by Side | the two files, line by line, with the line numbers and the changed words marked | exists; the code result gets the monospace face |
| Redline | the new file, one column, with the changed words marked (**the unified view**) | exists |
| Text View | the new file's wording in monospace with the line numbers in the gutter | exists (decision 176) |
| Raw Changes | the table of the changes | exists (decision 175) |

**There is no new "Code" tab** (the owner's answer of 2026-11-24, question 12.5). The colours
appear **only inside the existing views**: the Side by Side view and the Redline view and the Text
View draw the code in monospace, with the line numbers, and the syntax colours are the colours of
the words. **The owner must see the colours before the plan uses them**, so Part E starts by
taking the screenshots (section 14, Part E) and stops there until the owner picks.

---

## 8. (f) Paste text

**What it is.** Two boxes on the home screen: the old text and the new text. The user pastes into
them and compares, **without choosing any file**.

| Question | The answer |
| --- | --- |
| Where on the home screen? | **Settled (the owner's answer of 2026-11-24, question 12.6):** a small disclosure **under the two upload boxes**, worded **"Paste text instead"**. Opening it shows the two text areas and a **Compare pasted text** button. The home screen stays as simple as it is today; the upload boxes stay the first thing. |
| How big may the pasted text be? | **Settled (question 12.7):** the **text limit**, 10,000,000 bytes (`LIMITS.textBytes`, `packages/engine/src/model/limits.ts:14`), the same limit a `.txt` file has, for both boxes. The limit is checked **before** the comparison starts (IN-5), and the message is the same one a file over the limit gets (`MESSAGES.fileTooLarge`). |
| What is it compared as? | **Settled (question 12.7): 10 MB, read as plain text through the TXT reader.** The pasted text becomes an in-memory file named "Pasted old text" and "Pasted new text", and the comparison is the comparison of two `.txt` files. The pasted text is **not** code: a pasted prompt is prose (the owner's decision 6 is about files, and a pasted text has no file type). |
| Where does it run? | In the comparison worker, on the device, exactly like a file comparison. |
| Is it ever sent anywhere? | **No.** The text lives in the page's memory; the worker gets it and compares it; nothing is sent. The **privacy proof** (`tools/browser-checks/privacy.mjs`) watches every request of a comparison and of the four exports and fails when a request leaves our origin; **the paste path is added to that check** (a comparison of two pasted texts and their four exports, with every request watched), so the promise is proved and not only stated. The "How to check this yourself" text (`MESSAGES.howToCheckYourself`) stays true. |

---

## 9. (g) The homepage

### The four cards

| Card | What it shows | The groups under it |
| --- | --- | --- |
| **Documents** | a few formats and **"and more"** | **PDF** (PDF) and **Word documents** (DOCX). In Stage 12 the Documents card lists **only PDF and DOCX**: nothing that is not compared is shown, and nothing is marked "coming soon" (the owner's decision 4). Stage 13's ODT, RTF and DOC are listed **when Stage 13 has built them**. **PDF is never listed under word-processing** (the owner's decision 4). |
| **Text & Code** | a few formats and **"and more"** | the six groups of section 4: Plain text and writing; Markdown, prompts and instructions; Programming; Web and markup; Data, settings and API; Shell and project files |
| **Images** | PNG, JPG, JPEG, WEBP | **no second level**: there is no "and more" |
| **Vector** | SVG | **no second level** |

**Only formats DiffDoc really compares are ever shown. Nothing is marked "coming soon."** In
Stage 12 the Text & Code card's groups hold exactly the endings of section 4, because Stage 12
builds them all. In Stage 13 the Documents card's Word group grows by ODT, RTF and DOC, and in
Stage 14 and Stage 15 the new groups appear **when they are built**, never before.

### The two-level list

- **Tapping the card** (a real button) opens the **groups** of that card under it.
- **Tapping a group** (a real button) opens **all its formats** under it.
- One level is open at a time; tapping an open card closes it. The list is in the page, so it
  works with the keyboard and with a screen reader, and it needs no JavaScript beyond the two
  buttons.

### The keyboard and the screen reader

- Each card is a **real button**: Tab reaches it, Enter and Space open it, and it carries
  `aria-expanded` so the screen reader says whether the list is open. The card's name starts with
  the words on the card (WCAG 2.5.3, the rule the upload buttons already follow,
  `apps/web/src/Home.tsx:114`-`:126`).
- Each group is a real button with its own `aria-expanded`, and the formats are a plain list.
- The focus never jumps: opening a list does not move the focus; the arrow keys are not needed.
- The dark mode, the contrast rule (4.5:1) and the forced-colours rings apply to the new buttons
  as they do to the rest (Stage 11 Parts F and G).

### The sketch, on a phone (390 px)

```
  Compare your files
  Upload an old version and a new version to see
  exactly what changed.

  ┌──────────────────────────┐
  │ (file) Old version       │
  │ Click to upload or drag  │
  └──────────────────────────┘
        [ Swap ]
  ┌──────────────────────────┐
  │ (file) New version       │
  │ Click to upload or drag  │
  └──────────────────────────┘

     [ Compare Files ]

  Supported formats:
  ┌──────────────────────────┐
  │ (file) Documents      ›  │   ← a button; "and more"
  └──────────────────────────┘
  ┌──────────────────────────┐
  │ (code) Text & Code    ›  │   ← a button; "and more"
  │   Plain text and writing │   ← the groups, when it is open
  │   Programming            │
  │   …                      │
  └──────────────────────────┘
  ┌──────────────────────────┐
  │ (image) Images           │   PNG JPG JPEG WEBP
  └──────────────────────────┘
  ┌──────────────────────────┐
  │ (pen)   Vector           │   SVG
  └──────────────────────────┘
```

### The sketch, on a desktop (1400 px)

```
  Supported formats:
  ┌────────────────┐ ┌────────────────┐ ┌──────────┐ ┌──────────┐
  │ (file)         │ │ (code)         │ │ (image)  │ │ (pen)    │
  │ Documents   ›  │ │ Text & Code ›  │ │ Images   │ │ Vector   │
  │ PDF  DOCX      │ │ TXT  MD  JS …  │ │ PNG JPG  │ │ SVG      │
  │ and more       │ │ and more       │ │ JPEG WEBP│ │          │
  └────────────────┘ └────────────────┘ └──────────┘ └──────────┘
        │ tap                │ tap
        ▼                    ▼
  ┌────────────────┐ ┌────────────────────────────┐
  │ PDF             │ │ Plain text and writing      │
  │   PDF           │ │   txt text log out err rst  │
  │ Word documents  │ │   adoc asciidoc org tex bib │
  │   DOCX          │ │   diff patch                │
  │                 │ │ Markdown, prompts …         │
  │                 │ │   md markdown mdx …         │
  └────────────────┘ │ Programming                  │
                     │   js ts py go rs …           │
                     │ Web and markup               │
                     │ Data, settings and API       │
                     │ Shell and project files      │
                     └────────────────────────────┘
```

---

## 10. (h) The limits

| What | The limit | Where it is | Note |
| --- | --- | --- | --- |
| Any file | 50,000,000 bytes | `LIMITS.anyFileBytes`, `packages/engine/src/model/limits.ts:5` | unchanged |
| **Prose (the TXT path)** | 10,000,000 bytes | `LIMITS.textBytes`, `packages/engine/src/model/limits.ts:14` | the Text & Code limit of the prose path; **the line reader has its own limit, 1 MB** |
| **Markdown** | 1,000,000 bytes and 60 seconds of reading | `LIMITS.mdBytes` (`packages/engine/src/model/limits.ts:22`) and `LIMITS.mdReadSeconds` (`packages/engine/src/model/limits.ts:38`) | **unchanged** (SPEC decision 188) |
| **The code family (the line reader)** | **1,000,000 bytes** (1 MB) | `LIMITS.codeBytes`, `packages/engine/src/model/limits.ts:30` | **changed by 12.15** (the owner's answer of 2026-11-27): a file read by the line reader is compared up to 1 MB, the same byte rule as the Markdown limit, and **a pair the pairing rule sends to the line reader is held to 1 MB on BOTH sides** (a `.txt` with a `.md`, a `.txt` with a `.py`). A code file over 1 MB is refused with the Markdown wording: "This file is 1.1 MB. DiffDoc compares files up to 1 MB." A `.txt` with a `.txt` keeps 10 MB, and a `.md` with a `.md` keeps 1 MB. |
| **XML** | 256 levels of nesting | `LIMITS.xmlMaxDepth`, `packages/engine/src/model/limits.ts:61` | only for the readers that parse XML today (Word and SVG). Stage 12's line reader does not parse XML, so it does not apply; the hostile pair proves the point |
| SVG | 10,000,000 bytes, 100,000 elements | `LIMITS.svgBytes` (`packages/engine/src/model/limits.ts:39`), `LIMITS.svgMaxElements` (`packages/engine/src/model/limits.ts:45`) | unchanged (Vector stays as it is) |
| Images | 50 megapixels, refused over 120 | `packages/engine/src/model/limits.ts:8`, `packages/engine/src/model/limits.ts:13` | unchanged |

**One limit is new: the line reader's own, 1 MB** (decision 12.15, the owner's answer of
2026-11-27); the prose path keeps the text limit that already exists. The one line of Known limits
that holds every number
(`packages/engine/src/model/messages.ts:105`) is reworded to name the code family as well, and
**every number still comes from `LIMITS`** (the test that raises every limit and
says the lines change with them keeps running).

---

## 11. (i) The answer key

**Every existing pair stays at 0 missed changes and 0 false alarms**, and **no existing
`expected.json` changes**. The prose path is protected by `txt-golden.json`, so the new pairs
never touch it.

The new pairs (about 20), each with a **find-it** and a **leave-alone** side:

| Group | Find-it | Leave-alone |
| --- | --- | --- |
| Plain text and writing | `txt-14-prose-paragraph-split` (a blank line added: the two cards of probe 1, recorded so the behaviour is frozen on purpose) | `txt-15-crlf-vs-lf` (the same text with LF and with CRLF: no changes) |
| Markdown, prompts and instructions | `md-09-prompt-file-edited` (a `.prompt.md` file with a word changed) | `md-10-readme-same-content` (the same README under two names) |
| Programming | `code-01-js-word-changed` (probe 7: one word changed, one card at the line), `code-02-py-indent-changed` (two spaces -> four: one Minor card), `code-03-line-added`, `code-04-line-removed`, `code-05-function-moved` | `code-06-tab-vs-spaces` (a tab against four spaces with Ignore spacing on: no changes) |
| Web and markup | `web-01-css-rule-changed`, `web-02-html-tag-changed` (HTML is read by the **line reader**), `web-03-xml-attribute-changed` | `web-04-html-words-only` (the same words with the markup's spacing changed, Ignore spacing on) |
| Data, settings and API | `data-01-json-value-changed`, `data-02-yaml-value-changed`, `data-03-toml-value-changed` | `data-04-package-json-same` (the same bytes under two names) |
| Shell and project files | `shell-01-sh-line-changed`, `shell-02-dockerfile-line-changed` | `shell-03-makefile-same` |
| **Mixed pairs (the owner's answer of 2026-11-24, question 12.1)** | `mix-01-txt-vs-py` (a `.txt` against a `.py`: **the line reader for both**, because the two files would use different readers), `mix-02-md-vs-txt` (a `.md` against a `.txt`: **the line reader for both**), `mix-03-json-vs-txt` (a `.json` against a `.txt`: **the line reader for both**) | `mix-04-py-vs-js` (a `.py` against a `.js`: the **line reader** for both, the same reader) |
| Safety | `unsafe-41-binary-named-py` (refused), `unsafe-42-huge-single-line`, `unsafe-43-deep-json`, `unsafe-44-deep-xml`, `unsafe-45-script-file` (a **harmless** script: the only thing it would do if it were ever run is create a marker file with a unique name, and the test proves the marker file does not exist after the comparison) | |

**The mixed pairs say which reader each side is read by**, because that is the rule the owner
settled: the same reader for both when the two files use the same one, and **the line reader for
both** when they would use different ones (section 5, item 5). The eval reads the file names from
each pair's `expected.json` (`scripts/eval.mjs:205`), so a mixed pair is scored with the two
names it has.

**The generator** (`tools/answer-key/generate.py`) writes the new pairs, and
`answer-key/scored.json` grows by their names. **The eval's own list of formats**
(`const READ = ['txt', 'md', 'docx', 'pdf', 'png', 'jpg', 'webp', 'svg']`,
`scripts/eval.mjs:192`) grows with the Text & Code family, so the pairs are scored and not left
"not scored yet".

---

## 12. (j) Questions for the owner

Each question has options and a recommendation. **All seven were answered on 2026-11-24**; the
answers are word for word in **section 1a**, and every part they touch is changed. The answer is
written under each question.

**12.1 The pairing rule.** Today two files must be the same format (locked decision 6). With the
Text & Code family, what pairs with what?
- **Option A (recommended): any two Text & Code files pair with each other** (`.txt` with `.py`,
  `.md` with `.ts`). They are read into the same shared language and compared by the same
  comparer, so the rule is simple and never arbitrary. The "cannot pair" message is reworded.
- Option B: only the same **kind** pairs (prose with prose, Markdown with Markdown, code with
  code, data with data). More rules, and a user who renames a file gets a refusal.
- Option C: only the **same ending** pairs (as today). Then `.txt` with `.md` is refused, which
  the owner may find strange.

**ANSWERED (2026-11-24): Option A**, with the owner's rule: "ANY two Text & Code files may be
compared (.txt with .py, .md with .js). RULE: when both files use the same reader, that reader is
used; when the two files would use DIFFERENT readers ... BOTH files are read by the line reader."
(section 1a; section 5, item 5; the mixed pairs in section 11).

**12.2 The unified view for code.** Today's Redline marks the changed **words** inside the line.
A git-style unified diff marks whole **lines** as added or removed.
- **Option A (recommended): keep the word-level marks.** The change card names the exact words
  (DOC-2), the exports already carry them, and the same rule works for every format.
- Option B: mark whole lines as added or removed for the code family. Cleaner to read in a big
  diff, but it needs new card labels and a new rule in the engine.

**ANSWERED (2026-11-24): Option A — exact words.** The changed words inside the line are marked,
as they are today (section 1a; section 7).

**12.3 The labels for a code file.** A changed line of code is a "Paragraph changed" today,
because the shared language has paragraphs. Should the code family get its own labels?
- **Option A (recommended): three new labels — "Line added", "Line removed", "Line changed"**,
  in `CATALOGUE` (`packages/engine/src/model/catalogue.ts:37`) with the location "Line N" and the
  content type Text. "Paragraph added" for a line of code is wrong, and the three labels are
  cheap: the change type (Added/Removed/Modified), the filters, the exports and the views all
  work on the type, not on the label.
- Option B: keep "Paragraph added / removed / changed" and rely on the location ("Line 42"). No
  change to the catalogue, but the wording is wrong for code.

**ANSWERED (2026-11-24): Option A — three new labels: "Line added", "Line removed", "Line
changed"** (section 1a; Part D).

**12.4 The JSON and XML readers.** Stage 12 reads JSON, YAML, XML, HTML and the settings files as
**lines**. A JSON reader (one card per value, with its path: `settings.timeout`) and an XML reader
(one card per element) are much better, and much more work.
- **Option A (recommended): the lines first** in Stage 12, and the JSON path engine and the XML
  element engine in the ROADMAP's "later, maybe" list. Stage 12 stays inside its parts.
- Option B: the JSON path engine is built in Stage 12 as well (one more part, and it needs its
  own parser that keeps the line of every value).
- Option C: the XML element engine is built in Stage 12 (the engine already has an XML parser
  with its safety rules, `packages/engine/src/readers/xml.ts:1`-`:12`, but the change labels for
  XML's elements would be new).

**ANSWERED (2026-11-24): Option A — lines now; the JSON path engine and the XML element engine
stay in "Later"** (section 1a; the ROADMAP's "Later" list).

**12.5 The syntax colours and the licence.** The plan's choice is `refractor` (MIT). Is a
bundled highlighter with its licence served beside it acceptable, and is the size acceptable?
- **Option A (recommended): `refractor`**, the languages that are in the catalogue, the theme in
  our own stylesheet, the licence served from our own origin and named in the Privacy section.
- Option B: `lowlight` + `highlight.js` (MIT + BSD-3-Clause) — the same result, a different
  package.
- Option C: no syntax colours in Stage 12 (the code view is plain monospace). The smallest part
  and the smallest site.

**ANSWERED (2026-11-24): the owner WANTS the colours but must SEE them first.** No new "Code"
tab: the colours go inside the existing views. **Part E starts with the real screenshots** (a
real `.js` file of at least 40 lines and a real `.py` file, with changes; without and with
colours; light and dark; 1400 px and 390 px; the red and green change marks visible; saved in
`review-shots/` and shown to the owner) **and stops there until the owner picks.** Part E also
measures the real bytes the colours add to the built site and measures in a real browser that a
`style="..."` attribute inside HTML is blocked by the policy. If the owner says no, the code views
are plain monospace with line numbers (section 1a; section 7; Part E).

**12.6 Where "Paste text" goes on the home screen.**
- **Option A (recommended): a disclosure under the two upload boxes** ("Paste text instead"), so
  the home screen stays as it is today.
- Option B: a third box beside the two upload boxes (the home screen grows and the phone gets
  three boxes).
- Option C: a link in the top bar.

**ANSWERED (2026-11-24): Option A — "Paste text instead", a small disclosure under the two
upload boxes** (section 1a; section 8).

**12.7 The pasted text's limit and its reader.**
- **Option A (recommended): 10 MB (the text limit, `LIMITS.textBytes`), read as plain text**
  (the TXT path).
- Option B: a smaller limit for a paste (a paste is typed or pasted by hand; 1 MB is plenty).
- Option C: the pasted text is read as **code** (the line reader), so a pasted diff is shown line
  by line.

**ANSWERED (2026-11-24): Option A — 10 MB, read as plain text through the TXT reader** (section
1a; section 8).

---

## 13. Risks

- **A catalogue with a gap in it.** 150-odd endings and names are in one table. One ending
  written twice, or one left out, is a silent gap. **Part C writes a test that reads the table
  and checks that every ending in it is recognised, that no ending is in two places, and that the
  home page's list and the table are the same list.**
- **The line reader changes what a paragraph means.** The prose path must not change
  (`txt-golden.json` is protected). Part D's test says the prose path's cards are byte for byte
  the same, and the code path's cards are one line each.
- **A big file of code is slow.** 10,000 lines is 10,000 blocks. The align and the matcher have
  fast paths for long files, but **Part B measures it** (a 10,000-line file, the time and the
  memory) before the code is built. If it is too slow, the limit for the code family is lowered
  and the limit is raised only with a measurement.
- **The pairing rule changes locked decision 6.** The message "These two files can't be compared
  with each other..." must be reworded, and the SPEC must say the new rule (Part L).
- **A dependency with a licence.** The highlighter's licence must be served and named in the
  Privacy section, or the site's own promise ("every tool it ships has its licence beside it")
  is broken. Part E does it, and the release check (`scripts/check-release.mjs`) grows a line for
  it.
- **The colours must pass the contrast rule and the dark mode.** The theme's colours are measured
  in both schemes, as the Stage 11 colours were (Part E).
- **A second way in (the paste).** The privacy proof must cover it, or the promise is not proved
  (Part F and Part K).
- **The homepage changes.** TXT and MD leave the Documents card, and the mockup and the About
  text must agree with the new four cards. The mockup is the source of truth for the look
  (SPEC section 12), so the new cards are drawn in the mockup's own style and the difference is
  written down for the owner.
- **The red CI check.** **Nothing in Stage 12 starts until the check is green** (Part B). A red
  check on every push makes every other part unprovable.
- **The 15 s test timeouts that this part hit, and what they may mean for the red check.** The
  pre-commit hook **failed twice** while this plan was being written (2026-11-24), both times on
  **15 s test timeouts** and never on a wrong answer: the `text-07` tests in
  `apps/web/src/Result.test.tsx`, `apps/web/src/TextView.test.tsx`, `apps/web/src/Views.test.tsx`
  and `apps/web/src/Search.test.tsx` (the "Test timed out in 15000ms" lines in the hook's log).
  The cause is the machine, not the tests: vitest spawns **30 test workers** and this machine has
  **8 CPUs**, so the tests that read the answer key's 100-change file take longer than 15 s when
  they share the CPUs. **Correction (2026-11-26, Part B2): the 30 is the number of test files —
  vitest starts one fresh worker for each file over the whole run — and at most 8 of them run at the
  same time (measured: 378 samples every 0.2 s during the web tests, the highest count 8), so this
  is still not the proven cause of the 15 s timeouts.** **GitHub's CI runs the same tests**, so **Part B must check whether this is
  the cause of the red "Check" run of `7bad643`** (the run failed after 1 min 38 s, an early step
  and not a test timeout, so it is probably something else — but it must be checked, not
  assumed). **No timeout is ever raised to make a check pass**, and no check is skipped: Part B
  **reports** what it finds and **the owner decides**.
- **The Known limits grow.** The new formats add lines (the code family's limit, the paste's
  limit). No line is written twice, every number comes from `LIMITS`, and the tests that say so
  keep running.

---

## 14. The parts

Rules for every part (as in Stages 8 to 11): its own branch from the last accepted one, its own
commits through the pre-commit hook, its own report in `review-shots/`. It runs `npm run check` and
the browser checks for what it touched, runs the sync command, and stops. **No part starts the
next. No existing `expected.json` changes.** A part that cannot meet its done-when stops and
tells the owner rather than lowering a bound or weakening a check.

### Part A: the plan (this document)

**Goal:** the plan for Stage 12, with every fact measured.

**Files touched:** `docs/STAGE12_PLAN.md` (new), `docs/ROADMAP.md`.

**Done when:** the plan exists; the owner's decisions of 2026-11-24 are in it word for word; the
probes of section 3 are in it with their raw output; the catalogue of section 4 lists every
ending and name exactly once; **the seven questions of section 12 are answered by the owner**
(the answers are in section 1a).

### Part B: **the red GitHub check first**, then the measurement

**Goal:** the check on every push is green again, and the text engine is measured.

- **The red check, first.** The "Check" workflow **failed on its first run** (commit `7bad643`,
  after **1 min 38 s**; an early step, not a test timeout).
  - **Find the cause — THE OWNER GETS THE LOG.** The steps, exactly:
    1. Open **GitHub**.
    2. Open the **diffdoc** repository.
    3. Open the **Actions** tab.
    4. Open the **red "Check" run of `7bad643`**.
    5. Click the **red step** (the step that failed).
    6. **Copy its text into the chat.**

    **Never a token.** No token is ever asked for, written down or pasted into a chat, and the
    agent never asks for one. (The repository is private and this machine has **no `gh`** —
    measured: `gh: not found` — and the GitHub API answers **404** without a token — measured:
    `curl -o /dev/null -w "%{http_code}" .../actions/runs` -> `404`. So the owner reads the log
    in the browser and copies the text; a log is not a secret.)
  - **Reproduce it.** In a clean copy of the repository (a `git worktree`, removed afterwards),
    the four steps of `.github/workflows/check.yml` are run one at a time: `npm ci --include=dev`
    (`:42`-`:46`), `node scripts/fetch-pdf-font.mjs` and `node scripts/fetch-ocr-model.mjs`
    (`:48`-`:63`), and `npm run check` (`:65`-`:68`). **What is already measured on this machine
    (2026-11-24):** `npm ci --include=dev --dry-run` ends with exit 0 ("added 72 packages in 2s")
    and both fetch scripts work (`fetch-pdf-font.mjs` -> "NotoSans-Regular.ttf: 431,364 bytes",
    exit 0). So the failure is **not** the lockfile and **not** the network on this machine.
  - **Check whether the 15 s test timeouts are the cause.** The pre-commit hook **failed twice**
    on this machine while this plan was written, both times on **15 s test timeouts** in the
    `text-07` tests (`Result.test.tsx`, `TextView.test.tsx`, `Views.test.tsx`,
    `Search.test.tsx`) while vitest started one worker per test file (30 files), at most 8 at a
    time (measured in Part B2; section 13's risk). **GitHub's CI
    runs the same tests**, so Part B checks this too: the run of `7bad643` is read for the step
    that failed, and the `npm run check` step is run **on an idle machine** and its time is
    written down. **No timeout is ever raised to make a check pass**, and no check is skipped:
    Part B **reports** what it finds and **the owner decides**.
  - **Fix it** and commit it. **The agent never pushes**: the owner pushes the branch, and the
    run is watched in the Actions tab.
  - **The run is green** before anything else in Stage 12 starts. The green run's number is in
    the report.
- **Then the measurement.** The nine probes of section 3 move into the repository as
  `tools/probe-text.mjs` (a script that writes the pairs, shows the bytes with `od -c` and runs
  the engine), so the numbers are re-runnable by anyone. **The measurement of the line reader's
  shape**: a file of 1,000, 5,000 and 10,000 lines, compared with itself and with an edited copy,
  with the time and the memory written down, and the load written next to every number (the
  lesson of Stage 10, decision 191 (e)).

**Files touched:** the fix (whatever it is), `tools/probe-text.mjs` (new), the report.

**Done when:** the check workflow's run is green (the owner confirms it in the Actions tab, and
the report says which run); the probe script is in the repository and its output matches section
3; the line reader's time and memory for 1,000, 5,000 and 10,000 lines are written down.

### Part C: the recognition rules (the catalogue)

**Goal:** DiffDoc knows the Text & Code family's files, by ending and by name, and says so.

- The recognition table (`packages/engine/src/intake/codeFormats.ts`, new): every ending and
  every name of section 4, **each exactly once**, with its reader and its group.
- The front desk: the ending first, the whole name second; the text-byte check stays; a file
  whose ending is ours but whose bytes are binary is **damaged**.
- **The pairing rule (the owner's answer of 2026-11-24, question 12.1), word for word:**

  > **ANY two Text & Code files may be compared (.txt with .py, .md with .js). RULE: when both
  > files use the same reader, that reader is used; when the two files would use DIFFERENT
  > readers (for example .txt = the TXT reader and .py = the line reader, or .md = the Markdown
  > reader and .txt), BOTH files are read by the line reader.**

  The front desk decides the **pair**'s reader before it reads either side: the two files'
  readers are looked up, and if they are not the same, **both** sides are read by the **line
  reader**. The table of section 5 says what that means for each pair.
- The "it compares" sentence (`packages/engine/src/model/messages.ts:11`) and the refusal's
  wording.
- The tests: every ending in the table is in it **with its reader**; no ending is in two places;
  a binary file named `.js` is refused; the prose path's cards are unchanged; **the pairing rule
  gives the reader the table says** (the same reader for both when the two are the same, the line
  reader for both when they are not).

**Files touched:** `packages/engine/src/intake/codeFormats.ts` (new), `intake.ts`, `detect.ts`,
`packages/engine/src/model/file.ts`, `packages/engine/src/model/messages.ts` and their tests.

**Done when:** **every ending and every name of section 4 is in the table with its reader**;
the table has no ending twice; **the class (3) files stay refused with today's message until
Part D has built the line reader** (a `.js` file is still refused with "DiffDoc doesn't support
.js files." at the end of this part); **no ending is ever sent to the TXT reader as a stop-gap**
— the TXT reader is used only for the prose endings of section 4; a binary `.py` file is refused;
and `npm run check` is green.

### Part D: the line reader

**Goal:** a code file is read line by line, so a change names the line.

- The new reader (`packages/engine/src/readers/code/read.ts`): one block per line, the line's
  number as the block's place, the same shared language.
- The format family in the model (`packages/engine/src/model/file.ts:4`) and the wiring in
  `packages/engine/src/compare.ts:372`-`:381`.
- **The three new labels — "Line added", "Line removed", "Line changed"** (the owner's answer of
  2026-11-24, question 12.3) in `packages/engine/src/model/catalogue.ts:37`, with the location
  "Line N" and the content type Text.
- The tests: the prose path is byte for byte unchanged (`txt-golden.json`), a code pair gives one
  card per changed line, **the location is the changed line and not the paragraph's first line**
  (the finding of probe 7: a change on line 12 must say "Line 12", and today the engine says
  "Line 11").

**Files touched:** `packages/engine/src/readers/code/read.ts` (new), `model/file.ts`,
  `model/catalogue.ts`, `compare.ts`, `compare/text.ts` (only if a label needs it), the tests.

**Done when:** **a `.js` pair is read and gives one card per changed line**, with the labels
"Line added", "Line removed" and "Line changed"; **the location is the exact changed line**
(the probe-7 finding: a change on line 12 says "Line 12"); the prose path's golden file is
unchanged; the mixed pairs of section 11 are read with the reader the pairing rule says; and
`npm run check` is green.

### Part E: the views, and the screenshots the owner must see first

**Goal:** the owner sees what the syntax colours look like **inside the existing views**, and
picks.

**This part starts with pictures and STOPS there until the owner picks** (the owner's answer of
2026-11-24, question 12.5). **There is no new "Code" tab**: the colours go inside the
views that already exist (Side by Side, Redline, Text View), so a code result has the same tabs
as every other document result.

- **The real pair.** A real `.js` file of **at least 40 lines** and a real `.py` file, each with
  **changes** (a word changed, a line added, a line removed, an indentation changed).
- **The screenshots**, all of them saved in `review-shots/` and **shown to the owner**:
  - the same pair **WITHOUT colours** and **WITH colours** (`refractor`);
  - **in the light colour scheme and in the dark one**;
  - **on a desktop of 1400 px and on a phone of 390 px**;
  - **with the red and green change marks visible** (the old words struck in red, the new words
    highlighted in green), so the owner can see that the colours and the change marks live
    together and do not fight.
- **The two measurements:**
  - **the real bytes the colours add to the built site**: the site is built **with** and
    **without** the highlighter, and `du -b` of `apps/web/dist` gives the two numbers (the
    difference is what the colours cost).
  - **in a real browser**, that a `style="..."` attribute inside HTML is **blocked** by the
    policy. The policy's rule says so (`apps/web/csp.ts:11`, no `style-src`, so `style-src-attr`
    falls back to `default-src 'self'`); the browser proves it, with the violation printed.
- **Then the owner picks.** If the owner says no, the code views are **plain monospace with line
  numbers** and there is no highlighter at all. If the owner says yes, the rest of Part E
  follows: the highlighter in `apps/web` (never in `packages/engine`: **the colours never change
  a result**), the theme in `apps/web/src/styles.css` as **class names** (never a `style="..."`
  attribute in an HTML string), the licence served from our own origin and named in the Privacy
  section, the contrast of every token colour in both schemes, the forced-colours rings, the
  phone, and the browser check for a code pair in the three browsers.

**Files touched:** the real pair (in `answer-key/pairs/` or in `tools/`), the screenshots
(`review-shots/`), `apps/web/src/Result.tsx`, `apps/web/src/styles.css`,
`apps/web/public/` (the licence), `packages/engine/src/model/messages.ts` (the Privacy list),
`tools/browser-checks/code-view.mjs` (new). **No new tab is added.**

**Done when:** the screenshots of the real pair (with and without the colours, light and dark,
1400 px and 390 px, with the red and green marks visible) are saved in `review-shots/` and shown
to the owner; the two measurements (the bytes the colours add to `apps/web/dist`, and the
browser's proof that a `style="..."` attribute inside HTML is blocked) are written down; **the
part stops there until the owner picks**, and what the owner picked is written in the report. If
the owner picked yes, the rest of the part is finished as described above: every token colour
passes 4.5:1 in both schemes, no request leaves our origin, the licence is served and named, and
the browser check passes in the three browsers on a desktop and a phone.

### Part F: Paste text

**Goal:** two boxes, two pastes, one comparison, no file.

- The two text areas and the button on the home screen (question 12.6's answer), the limit
  (question 12.7's answer), the refusal message when the pasted text is over the limit.
- The pasted text becomes an in-memory pair of text files and is compared like any other pair.
- The privacy check grows the paste path (a comparison and the four exports, with every request
  watched).

**Files touched:** `apps/web/src/Home.tsx`, `apps/web/src/styles.css`,
  `tools/browser-checks/privacy.mjs`, the tests.

**Done when:** a pair of pasted texts is compared on the site; the text over the limit is refused
with the same message a file over the limit gets; the privacy check watches the paste path and
fails when a request leaves our origin; the keyboard and the screen reader reach both boxes.

### Part G: the homepage (the four cards)

**Goal:** the home screen shows the four cards and the two-level list.

- The four cards (Documents, Text & Code, Images, Vector), the groups, the formats
  (`apps/web/src/Home.tsx:27`-`:31` is replaced).
- The keyboard, the screen reader, the dark mode, the contrast, the phone and the desktop.
- The mockup's own style, and the difference from the mockup written down for the owner
  (SPEC section 12: the mockup is the source of truth for the look).
- **Only formats DiffDoc really compares are shown; nothing says "coming soon".**

**Files touched:** `apps/web/src/Home.tsx`, `apps/web/src/styles.css`, `apps/web/src/Home.test.tsx`,
  the browser checks.

**Done when:** the four cards are on the screen; the Documents and Text & Code cards open their
groups and the groups open their formats; the Images and Vector cards do not open a second level;
every format listed is one DiffDoc really compares; the keyboard walk and the names check pass.

### Part H: the limits and the wording

**Goal:** every limit and every sentence is true again.

- The Known limits line (`packages/engine/src/model/messages.ts:101`) reworded for the new
  groups, with every number from `LIMITS`.
- The About section's format sentence (`:460`).
- The "it compares" sentence (`:11`) and the refusal messages.
- The new lines in the Known limits groups (`MESSAGES.knownLimitGroups`), no line written twice.

**Files touched:** `packages/engine/src/model/messages.ts` and its test, `docs/SPEC.md` (section 7
and section 8).

**Done when:** every number in the Known limits comes from `LIMITS` (the test that raises every
limit still passes), no line is written twice, and every sentence names only formats DiffDoc
really compares.

### Part I: the answer key

**Goal:** the new pairs are scored, and every old pair stays at 0 / 0.

- The pairs of section 11, written by the generator (`tools/answer-key/generate.py`), and
  `answer-key/scored.json` grows.
- The eval's list of formats (`scripts/eval.mjs:192`) grows with the Text & Code family.
- **No existing `expected.json` changes.**

**Files touched:** `tools/answer-key/generate.py`, `answer-key/scored.json`, `answer-key/pairs/**`,
  `scripts/eval.mjs`.

**Done when:** `npm run eval` reports **0 missed changes and 0 false alarms** for every scored
pair, the new pairs included; `npm run eval:slow` passes; no existing `expected.json` changed.

### Part J: the safety

**Goal:** a hostile file cannot hurt the site.

- The hostile pairs of section 6: a script, a huge single line, a binary file named `.py`, a
  deeply nested JSON and a deeply nested XML.
- **The script pair is harmless.** `unsafe-45-script-file` holds **no deleting and no changing
  command**: the only thing it would do if it were ever run is **create a marker file with a
  unique name** (for example `/tmp/diffdoc-was-run-<a unique name>`). The test looks for that
  marker file by name **after** the comparison and **fails if it is there**.
- The safety check (`tools/browser-checks/safety.mjs`) and the stress suite
  (`tools/stress/run.mjs`) cover them.
- The proof that nothing is run (section 6).

**Files touched:** `tools/answer-key/generate.py`, `answer-key/pairs/**`,
  `tools/browser-checks/safety.mjs`, `tools/stress/run.mjs`.

**Done when:** every hostile pair is refused or read safely, the stress suite passes, and the
script pair's proof holds: **the marker file the script would have created does not exist after
the comparison** (the test fails if it does).

### Part K: the exports and the checks

**Goal:** a code result exports like every other result, and the checks know the new format.

- The four exports for a code pair (JSON, HTML, PNG, the PDF report): the code's words and its
  line numbers, no colours needed.
- The privacy check covers the new format and the paste path.
- The browser checks that walk every format are extended with a code pair.

**Files touched:** `apps/web/src/export/`, `tools/browser-checks/exports.mjs`,
  `tools/browser-checks/privacy.mjs`, `tools/browser-checks/walk.mjs`.

**Done when:** the four exports of a code pair match the screen (the export check), and the
privacy check proves that nothing leaves the device for the new format or the paste path.

### Part L: the SPEC, the ROADMAP and the report

**Goal:** the decisions are written down where the next stage will find them.

- The SPEC decision for Stage 12: the new formats, the pairing rule (locked decision 6's change),
  the labels (question 12.3's answer), the limits, the wording.
- The ROADMAP: Stage 12 done, Stage 13 to 15 planned, the "later, maybe" list (the JSON path
  engine, the XML element engine) and the "not planned" list (PST, INDD, PUB, PAGES, KEY,
  NUMBERS, MOBI, AZW3).
- `CLAUDE.md`: the new formats, the new commands.
- The report: `review-shots/s12.md`.

**Done when:** the SPEC holds the decision, the ROADMAP holds the stage, and the report holds the
measurements.

---

## 15. The open items carried into Stage 12

1. **The "Check" workflow failed on its first run** (commit `7bad643`, after 1 min 38 s). **Part B
   reads its log, finds the cause, fixes it and shows the run green, BEFORE anything else in
   Stage 12.**
2. **Netlify serves `netlify.toml` as a public file**, and its dashboard showed **errors on 3 of
   18 requests**. **Both are for Stage 11 Part H2, which now comes after the new formats.**
   Nothing in Stage 12 touches the deploy; the two facts are written down here so that Part H2
   starts with them in hand.
3. **The GitHub token expires on 23 December 2026** (the owner renews it). No token is ever asked
   for, written down or pasted into a chat by the agent.

---

## 16. What is NOT in Stage 12

- **Images and Vector stay exactly as they are** (the owner's decision 3).
- **CSV and TSV** are Stage 14 (with the cell-by-cell engine). **SVG stays in Vector.**
- **ODT, RTF and DOC** are Stage 13. **XLSX, XLS, ODS, CSV and TSV** are Stage 14. **PPTX and
  ODP** are Stage 15.
- **EPUB, EML, MSG and XPS** are "later, maybe". **PST, INDD, PUB, PAGES, KEY, NUMBERS, MOBI and
  AZW3** are not planned.
- **The JSON path engine and the XML element engine** are "later, maybe" (question 12.4).
- **The server helper** stays out (locked decision 7).
- **No existing `expected.json` changes**, and **the protected files never change**
  (`txt-golden.json`, `apps/web/csp.ts`, `apps/web/public/_headers`, `apps/web/vite.config.ts`,
  `apps/web/src/export/golden`).
