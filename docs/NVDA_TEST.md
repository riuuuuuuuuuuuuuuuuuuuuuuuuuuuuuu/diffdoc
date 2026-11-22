# The NVDA test (the owner's own screen reader test)

**What this is:** the test you run on your own Windows PC with **NVDA**, the free screen reader, by
hand. You listen to the site and write down what you heard. **Nothing here is measured by a
computer:** the answers are yours, from your ears.

**Why:** the site has to work for people who read it with a screen reader. The developers can check
that every control has a name and that every colour passes the contrast rule, but only you can say
whether what you hear is **understandable**. A name can be "correct" and still be useless.

**Who reads it:** **NVDA on your own Windows PC.** You said you work on Windows and have no Mac and
no iPhone, so **NVDA is the one reader this test is for**. There is no Mac and no iPhone here, so
**no other reader is used or mentioned anywhere**.

**How long it takes:** about 30 to 40 minutes, once.

**What the test is not:** it does not decide whether the site is good enough to launch. It finds the
places where the site says something that is hard to hear, so they can be fixed.

---

## 1. Install NVDA (it is free)

1. Open **https://www.nvaccess.org/** in your browser.
2. Click **Download** (the big button in the middle of the page).
3. On the download page, click the file for **Windows**. It is a file called something like
   `nvda-*-x64.exe`. Your browser may ask whether you want to keep it: say yes.
4. Double-click the downloaded file to start the install. Click **Next** through the questions.
   Everything can stay as it is.
5. When the install finishes, **NVDA starts by itself** and you will hear a welcome speech. If you
   closed it, you can start it again from the desktop: there is an **NVDA** icon on your desktop, or
   press **Windows key**, type **NVDA** and press **Enter**.

**NVDA is free**, and it is the official screen reader for Windows (the site nvaccess.org is NV
Access, the organisation that makes it).

### The keys you will need

| Key | What it does |
| --- | --- |
| **Insert** | The **NVDA key**. Almost every NVDA command is "NVDA key" plus another key. (You can change it to the Caps Lock in NVDA's own settings; the default is Insert.) |
| **Ctrl** | Stops NVDA talking. Press it once to stop the speech, and again to let it speak again. |
| **Ctrl + C** | Stops everything for good (until you press it again). |
| **Down arrow** | Reads the next line. |
| **Up arrow** | Reads the line above. |
| **NVDA + Down arrow** | Reads the line the cursor is on, from the top of that line. |
| **NVDA + Home** | Jumps to the top of the page and reads from there. |
| **Tab** | Moves to the next control (the next button, the next box). |
| **Shift + Tab** | Moves to the control before. |
| **Enter** or **Space** | Presses the control the focus is on. |
| **NVDA + Q** | **Quits NVDA.** Use this when you are done. |

**Two modes.** NVDA has two ways of moving around: the **browse mode** (reading the page with the
arrow keys) and the **focus mode** (inside a box you are typing in). You will hear which one you
are in. The test below does not need you to change modes: if you are typing in the search box, press
**Escape** to leave it.

---

## 2. Open DiffDoc

The site has to be open in **Chrome or Edge** (the usual browsers on Windows), and it has to be the
**built** site, not the development server.

### The way that works today: your own computer

On the computer that has the repository:

```
npm run build
npm run preview -w @diffdoc/web -- --port 4173
```

Leave that window open. It says `Local: http://localhost:4173/` when it is ready.

Then open **http://localhost:4173/** in Chrome or Edge.

**If you would rather not use your own computer**, wait for the **preview link of Part H**: Part H
puts the site online with a link you can open in any browser. The whole test is then done on that
link, and the only change is the address you type.

### The files to use

They are in the repository, in the `answer-key/pairs/` folder:

| What it is for | The two files |
| --- | --- |
| A document result (item 2) | `answer-key/pairs/text-01-words-edited/old.txt` and `new.txt` |
| A picture result (item 3) | `answer-key/pairs/img-34-real-market/old.jpg` and `new.jpg` |
| An SVG result (item 4) | `answer-key/pairs/svg-08-moved-and-changed/old.svg` and `new.svg` |
| A scanned PDF with an **Unsure** mark (item 5) | `answer-key/pairs/pdf-27-low-confidence/old.pdf` and `new.pdf` |

**If a folder is missing**, it is built on demand:

```
node scripts/build-oversized-pdf.mjs
```

That is only needed for the very large PDF; the four pairs above are in the repository already.

---

## 3. What to listen for

For every item: **press Tab** to move from one control to the next, and **listen to what is said
each time**. Write down what you heard, in your own words, and tick the box when it is what you
expected.

A tick means: **you heard a name that told you what the control is, without looking at the
screen.** If you had to look to know what a control was for, it is not a tick: write down what you
had to look at.

### Item 1: the home screen

Open the site and press **Tab** a few times.

| What you do | What you should hear | Tick |
| --- | --- | --- |
| The first Tab | The name of the site's link at the top ("DiffDoc home") | ☐ |
| Tab again | "About", then "Privacy", then the name of the button that switches the colours ("Switch to dark mode" or "Switch to light mode") | ☐ |
| Tab to the first big box | Something like "Old version: click to upload or drag and drop, old file previous version" | ☐ |
| Tab to the second big box | The same, with "New version" and "New file current version" | ☐ |
| Tab past the two boxes | The four headings of the Known limits ("Scanned pages", "Pictures", "Files and sizes", "Word"), each one saying that it can be opened | ☐ |
| Tab into the Privacy section | The nine licence links, each with a name that says which licence it is | ☐ |
| Tab once more | The focus goes **past the end of the page** (NVDA says "blank" or the browser's own thing) and does not come back to the first box | ☐ |

**Also listen for this:** nothing should be said twice, and nothing should be said by itself while
you are only moving about.

### Item 2: a document result

Choose `old.txt` and `new.txt` and press **Compare Files**.

| What you do | What you should hear | Tick |
| --- | --- | --- |
| The result appears | The name of the new file, then the summary: how many changes, and how many were added, removed and modified | ☐ |
| Press Tab | "Back to your files", then "Export Report" | ☐ |
| Tab into the search box | "Search the changes and the text" | ☐ |
| Type a word (say "the") | **Nothing is said while you type.** After you stop for about a second, you hear how many changes and how many places were found | ☐ |
| Press Escape | The search is cleared and the focus leaves the search box | ☐ |
| Tab to the three filter buttons | "+ Added", "− Removed", "~ Modified" | ☐ |
| Tab to "Content" | "Content", and that it can be opened | ☐ |
| Tab to the Ignore row | "Ignore spacing", "Ignore capitals", "Ignore punctuation" | ☐ |
| Tab into the list of changes | The first change: its type, what changed, and where ("Text changed, line 1") | ☐ |
| Tab through three changes | Each change says its type, its label and its place | ☐ |
| Press **N** (the letter) | The next change is made current and you hear "Change 2 of 3" (or however many there are) | ☐ |
| Press **P** | The change before | ☐ |
| Press **/** (the slash) | The focus jumps into the search box | ☐ |

**Also listen for this:** when you press **N** or **P**, you should hear the new place of the
change, and **not** a long list of everything on the page.

### Item 3: a picture result

Compare `old.jpg` and `new.jpg` (the market photograph).

| What you do | What you should hear | Tick |
| --- | --- | --- |
| The result appears | The file name, then the summary | ☐ |
| Tab to the picture | The picture's own name ("Old version: old.jpg" and "New version: new.jpg") | ☐ |
| Tab to the slider | "Sensitivity", and what it does ("Ignoring colour differences under ...") | ☐ |
| Tab to the change list | The three changes, each one saying "Area changed" and where it is | ☐ |
| Tab into the picture panes | The name of the pane: "Old picture. Drag to move, scroll or pinch to zoom, plus and minus to zoom, arrow keys to move, 0 to fit" | ☐ |
| Look at the picture (with your eyes) | Every coloured box has a **symbol in it**: a **+** for added, a **−** for removed and a **~** for changed, and a number next to it | ☐ |
| Press Tab once more | The focus moves on; it does not get stuck in the picture | ☐ |

### Item 4: an SVG result

Compare `old.svg` and `new.svg`.

| What you do | What you should hear | Tick |
| --- | --- | --- |
| The result appears | The file name, the summary, and that the view is the source view | ☐ |
| Tab to the source rows | The elements of the SVG, one per line, with the changed ones marked | ☐ |
| Tab into the picture tabs (the five view buttons) | Each tab's name: "Side by Side", "Overlay", "Slider", "Fade", "Flicker" | ☐ |
| Tab into the drawing | The areas of the drawing that differ, each with its symbol and its place | ☐ |

### Item 5: a scanned PDF, and the "Unsure" mark

Compare `old.pdf` and `new.pdf` from `pdf-27-low-confidence`. This pair is a **blurred scan**, so the
reading of the page is not sure of every word.

| What you do | What you should hear | Tick |
| --- | --- | --- |
| The comparison starts | A line saying how long the reading may take ("Reading 1 scanned page may take about ...") | ☐ |
| While it reads | The line says how far it has got ("Reading pages: 1 of 1"), and it does not say the same thing over and over | ☐ |
| The result appears | The change, and on its card the words **"Read from a scan"** and **"Unsure"** | ☐ |
| The change itself | One line saying **why** it is unsure (a short line under the change) | ☐ |
| The document view | The old words and the new words, the old ones struck through and the new ones marked | ☐ |

**Also listen for this:** the reading of the scan takes a while. NVDA should not read every page
count out loud as it goes; it should say where it is now and now and then.

### Item 6: the export menu

On any result, press **Tab** until you hear "Export Report", then press **Enter**.

| What you do | What you should hear | Tick |
| --- | --- | --- |
| The menu opens | The four exports, each with its name and a short line saying what it is ("JSON, every change with all its fields, for other programs", and so on) | ☐ |
| Press **Escape** | The menu closes and the focus is back on the "Export Report" button | ☐ |
| Press **Enter** on "Export Report" again, then **Escape** | The same again | ☐ |

### Item 7: the progress line of a long comparison

Use the 300-page Word file if it is in your repository
(`answer-key/pairs/docx-20-repeated-swap/` is a smaller one that does the same thing).

| What you do | What you should hear | Tick |
| --- | --- | --- |
| The comparison runs | The line says what it is doing, and it changes a few times, not hundreds of times | ☐ |
| The result appears | The summary, once | ☐ |

---

## 4. The table to fill in

Print this page, or copy the table into a document. One table for the whole test.

| # | What you did | What you heard (in your own words) | Tick |
| --- | --- | --- | --- |
| 1 | The home screen | | ☐ |
| 2 | A document result | | ☐ |
| 3 | A picture result | | ☐ |
| 4 | An SVG result | | ☐ |
| 5 | A scanned PDF and the "Unsure" mark | | ☐ |
| 6 | The export menu | | ☐ |
| 7 | The progress line | | ☐ |

### Anything that went wrong

Write down anything that did not sound right: a control with no name, a name that did not tell you
what it was, something said twice, something said so often that you lost your place, a message you
did not expect, the screen going quiet when it should have said something.

| What you did | What happened | Which item |
| --- | --- | --- |
| | | |
| | | |
| | | |

---

## 5. What happens with the answers

The answers go into the report of this part and into the launch notes.

- **A tick everywhere** means the site reads well with NVDA, and that is written down as the
  result of this test.
- **A line that is not ticked** is a **finding**, and it goes on the list of things to fix. It is
  not a failure of the test: the test found something, which is what it is for.
- **Anything you could not do at all** (the site would not open, the browser did something odd) is
  written down exactly as it happened, and it is looked at first.

**One thing to remember:** this test is about **what you hear**. If something is on the screen but
NVDA says nothing about it, that is a finding worth writing down, even if you are not sure it
matters.

If anything in this document does not work as written, write down what you did and what happened
instead, and send that with the table. A step that does not work as written is a finding about the
site or the document, and it is worth as much as an answer.
