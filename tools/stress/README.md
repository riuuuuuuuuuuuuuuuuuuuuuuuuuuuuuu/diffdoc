# The stress suite

**What it is:** hostile files of every format, made from a fixed seed, and the rule that every one
of them must end in a clear message of ours or in a correct result.

**When it runs:** by hand, before a release (Stage 11's release checklist). It is **not** part of
`npm run check` and it is not part of the answer key. The scored hostile pairs of the answer key
(`unsafe-*`) are the promise the hook checks forever; this suite is the wider net.

**How long:** about 20 minutes in Node mode and about 20 minutes in browser mode on the
development machine. With `--minutes N` the suite keeps making **new** cases from the seed until
N minutes have passed, so the suite really runs for its time.

## Setup

The browser mode needs the built site and Playwright (not a dependency of the repo):

    npm run build
    export PLAYWRIGHT=~/.npm/_npx/<hash>/node_modules/playwright/index.mjs   # see tools/browser-checks/README.md
    npx playwright install chromium

## Run

    node tools/stress/run.mjs --mode node       # every case, through the engine
    node tools/stress/run.mjs --mode browser   # a smaller sample, through the built site
    node tools/stress/run.mjs --mode node --minutes 20    # the fixed cases, then new ones for 20 minutes
    node tools/stress/run.mjs --mode browser --minutes 20 # the same, through the built site

**Options:**

| Option | What it does |
| --- | --- |
| `--mode node` / `--mode browser` | Which half to run |
| `--seed <number>` | The seed of the random cases (default 20261118). The seed is printed with every run |
| `--only <format>` | One format only: `txt`, `md`, `word`, `pdf`, `png`, `jpg`, `webp`, `svg`, `code`, `odt`, `rtf`, `doc` (the last four are the answer key's own safety pairs) |
| `--seconds <n>` | The time limit of a case (default 120) |
| `--minutes <n>` | Keep making new cases from the seed until n minutes have passed (0, the default, is the fixed set of cases). The number of cases is printed with the summary |
| `--cases <dir>` | Where the cases are written (default `/tmp/dd-test/stress-cases`) |
| `--fails <dir>` | Where a failing case is kept (default `/tmp/dd-test/stress-fails`) |

## What a case is

Every case is a **mutation** of a small valid file of the answer key (`text-01-words-edited`,
`md-01-list-reordered`, `docx-01-text-edited`, `pdf-01-text-edited`, `img-01-one-area-edited`,
`img-04-resaved-jpg`, `img-09-png-vs-webp`, `svg-01-colour-changed`). The mutations are:

| The mutation | What it does to the file |
| --- | --- |
| `flip` | One to eight bytes are flipped |
| `cut` | The file is cut shorter, at a random place |
| `repeat` | A part of the file is repeated 200 to 1,000 times (a zip bomb of its own kind) |
| `junk` | 32 random bytes are put in at a random place |
| `zip-entry` | One zip entry's name is written over another's (the entries disagree) |
| `header-number` | A number in a header is changed (the size or the count the file declares) |
| `random` | The file is random bytes |

Three cases of every mutation of every format: 168 cases.

**The answer key's own safety pairs (Stage 12 Part J, Stage 13 Part I).** Twenty of them are run
as they are, not mutated: the Text & Code family's four (`unsafe-41-binary-named-py`,
`unsafe-43-deep-json`, `unsafe-44-deep-xml` and `unsafe-45-script-file`) and the sixteen of ODT,
RTF and DOC (`unsafe-46` to `unsafe-61`). Each one must end in a message of ours or in a correct
result, inside the same limits as every other case. The script pair is harmless: its only command
is `touch`, and it is never run (the plan's section 6); so are the three payloads of the new
formats (the proof is `scripts/safety-marker.test.mjs`).

**The extra cases (`--minutes`).** After the fixed ones, the suite keeps making new cases from
the same seed: the same mutations, but more of them (one to 64 bytes flipped, a part repeated
1,000 to 5,000 times, 32 to 1,024 random bytes put in), and random bytes of a random length
(64 bytes to 1 MB). Their names carry an `x` and their number (`pdf-flip-x170.pdf`), so a case
can be made again from the seed. A Markdown case is compared with the reading limit of SPEC
decision 188, the way the site does it, so a file the parser cannot finish ends in the message
of ours and not in a hang.

## The rule

Every case must end in **one of our messages** (a refusal from `model/messages.ts`) or in a
**result**, inside **120 s** and **1 GB**.

- In Node mode the case runs in its own process with `--max-old-space-size=1024`, and the process is
  killed after 120 s. A crash, a hang, an out-of-memory and an error that is not one of our
  messages are FAILs.
- In browser mode the case goes through the built site in Chromium, with the rules of the browser
  safety check (`tools/browser-checks/safety.mjs`): the result or the message on the screen within
  120 s, the renderer's memory under the line (base + 60 MiB for a refusal, 1 GB for a
  comparison), no dialog, no console message, no page error, and the page still works after the
  case (a small text pair is compared right after, in the same context).

A failing case is kept in the fails folder, and the seed is printed with it.

## Making a failing case again

The seed is the whole story: the same seed makes the same cases, in the same order.

    node tools/stress/run.mjs --mode node --seed <the seed> --only <the format>

The failing file itself is kept in the fails folder, so it can also be dropped into the site by
hand to see what it does.
