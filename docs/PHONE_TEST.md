# The phone test (the owner's own stopwatch test)

**What this is:** the test you run on your own two Android phones, with a stopwatch, by hand.
Every item is done **twice on each phone**, and you write the two times down. Nothing here is
measured by a computer: the times are yours, from your stopwatch.

**Why:** the times on the development machine are not the times on a phone. A phone is slower, and
the two phones here are not the same speed: the **Motorola Edge 50 Pro** is the fast one, the
**Moto G60** is the slow one. Both are timed, so the slow one is on the record too.

**What the test is not:** it does not decide whether the site is good enough to launch. It measures
how long DiffDoc takes on a real phone, so the answer is written down instead of guessed. Nothing
you measure here is promised on the site.

**How long it takes:** about 30 to 45 minutes per phone, so about an hour and a half for both.

---

## 1. Before you start: put the files on the phones

Copy these files onto **each** phone (a USB cable, or a cloud drive, or email them to yourself;
any way that puts them in the phone's Downloads folder works).

| What it is for | The two files |
| --- | --- |
| The 12 megapixel photo pair (item 1) | `tools/browser-checks/pairs/speed-12-mp-picture/old.jpg` and `new.jpg` |
| The 1 MB Markdown file (item 2) | `answer-key/pairs/md-08-one-mb/old.md` and `new.md` |
| The scanned page (item 3) | `answer-key/pairs/pdf-09-scanned-text-edited/old.pdf` and `new.pdf` |
| The export (item 4) | any of the above; the photo pair is the easiest |

**If a folder is missing**, it is built on demand. On the computer that has the repository:

```
node tools/browser-checks/make-speed-pairs.ts
node scripts/build-hostile-files.mjs
```

The first builds the 12 megapixel photo pair into `tools/browser-checks/pairs/speed-12-mp-picture/`.
The second builds the 1 MB Markdown file into `answer-key/pairs/md-08-one-mb/`.
(The scanned PDF pair is in the repository already, in `answer-key/pairs/pdf-09-scanned-text-edited/`.)

**The 12 megapixel photo pair** is two JPEGs of 4000 x 3000 pixels of a real photograph, with one
patch of it 45 levels brighter in the new file. **The 1 MB Markdown file** is a megabyte of ordinary
Markdown. **The scanned PDF** is a one-page scan of typed text.

---

## 2. Open DiffDoc on the phone

The site has to be open in the phone's browser, and it has to be the **built** site (the same one
the release will be), not the development server.

### The way that works today: your own computer, over your own Wi-Fi

On the computer that has the repository:

```
npm run build
npm run preview -w @diffdoc/web -- --host 0.0.0.0 --port 4173
```

Leave that window open. It says `Local: http://localhost:4173/` when it is ready, and it also
prints a **Network** line with the computer's address on your Wi-Fi (it looks like
`http://192.168.1.42:4173/`). That Network line is the address to type on the phone, so you can
skip the `ipconfig` step below if you read it off the screen.

If you would rather find the address yourself:

- **Windows**: press **Windows key + R**, type `cmd`, press Enter. In the black window type
  `ipconfig` and press Enter. Find the line that says **IPv4 Address** (it looks like
  `192.168.1.42`). Write that number down: it is your computer's address.

On the phone, open Chrome and go to

```
http://192.168.1.42:4173/
```

with **your** number in it. The DiffDoc home page comes up. If it does not, the phone and the
computer are not on the same Wi-Fi, or the firewall is blocking the port; try again with the
computer on the same Wi-Fi as the phone and the phone's own mobile data turned off.

**If this does not work for you**, that is fine: **wait for the preview link of Part H.** Part H
puts the site online with a link you can open on any phone, with no computer and no Wi-Fi. The
whole test is then done on that link, and the only change is the address you type.

### Write down the browser and its version

On the phone, open **Chrome → ⋮ → Settings → About Chrome** and write down the version number
(the one that looks like `120.0.6099.144`). Do this on **both** phones. The version goes in the
table, because a phone's speed depends on its browser as well as on the phone.

---

## 3. What to do for each item

Put the phone in the same state for every run: **close every other app and the browser's other
tabs**, and leave the phone plugged in or on full battery if you can.

The stopwatch starts when you tap **Compare Files** and stops when the result is on the screen
(the list of changes with the coloured cards is there). For the scan, also note the line that says
how long the reading may take.

### Item 1: the 12 megapixel photo pair

1. Open the site on the phone.
2. Tap the **old file** box and choose `old.jpg` (the 4000 x 3000 one).
3. Tap the **new file** box and choose `new.jpg`.
4. **Start the stopwatch** and tap **Compare Files** at the same moment.
5. **Stop the stopwatch** when the result screen is there.
6. Write the time down.

Do that **twice**. The first run is the warm-up (the phone is busy getting the file ready), so the
**second** run is the one that counts, but write both down.

### Item 2: the 1 MB Markdown file

1. Tap the **old file** box and choose `old.md`.
2. Tap the **new file** box and choose `new.md`.
3. **Start the stopwatch** and tap **Compare Files**.
4. **Stop the stopwatch** when the result is on the screen.

**This one must be well under 60 seconds.** The site's own limit for reading a Markdown file is 60
seconds; if it takes longer than that, the phone says so and refuses the file. Write down what you
see: either the time, or the message.

Do it **twice**.

### Item 3: the scanned page

1. Tap the **old file** box and choose `old.pdf` (the scan).
2. Tap the **new file** box and choose `new.pdf`.
3. **Start the stopwatch** and tap **Compare Files**.
4. Watch the line that says how long the reading may take (it says something like *"Reading 1
   scanned page may take about 15 seconds."*). Write that line down too.
5. **Stop the stopwatch** when the result is on the screen.
6. **If there is a progress bar** with a percentage, take a photo of the screen with your phone's
   camera, so the reading can be looked at later.

Do it **twice**.

### Item 4: the export

1. On the result screen of item 1 (the photo pair), tap **Export Report**.
2. Choose **JSON** and let it save.
3. **Start the stopwatch** before you tap the menu, and **stop it** when the file has saved (the
   phone shows the file, or a message says it was saved).
4. Do it again with the **PDF report** instead of JSON, and time that too.

Write down both times. **The PDF report is the slower of the two** and it is the one that matters
most.

---

## 4. The tables to fill in

Print this page, or copy the tables into a document. One set of tables per phone.

### Motorola Edge 50 Pro

Browser and version: ____________________  (for example: Chrome 120.0.6099.144)

| Item | What was timed | Run 1 | Run 2 | Notes (what you saw, what the phone said) |
| --- | --- | --- | --- | --- |
| 1 | 12 MP photo pair, file drop to result | ______ s | ______ s | |
| 2 | 1 MB Markdown file, file drop to result | ______ s | ______ s | under 60 s? yes / no |
| 3 | Scanned PDF, file drop to result | ______ s | ______ s | the line said: ____________________ |
| 3 | Scanned PDF, the reading itself | ______ s | ______ s | |
| 4 | Export, JSON | ______ s | ______ s | |
| 4 | Export, PDF report | ______ s | ______ s | |

### Moto G60

Browser and version: ____________________  (for example: Chrome 119.0.6045.163)

| Item | What was timed | Run 1 | Run 2 | Notes (what you saw, what the phone said) |
| --- | --- | --- | --- | --- |
| 1 | 12 MP photo pair, file drop to result | ______ s | ______ s | |
| 2 | 1 MB Markdown file, file drop to result | ______ s | ______ s | under 60 s? yes / no |
| 3 | Scanned PDF, file drop to result | ______ s | ______ s | the line said: ____________________ |
| 3 | Scanned PDF, the reading itself | ______ s | ______ s | |
| 4 | Export, JSON | ______ s | ______ s | |
| 4 | Export, PDF report | ______ s | ______ s | |

### Anything that went wrong

Write down anything that did not look right, in your own words: a message you did not expect, a
button that did nothing, the screen turning blank, the phone getting very hot, the browser closing
the tab by itself, the result looking wrong.

| What you did | What happened | Which phone |
| --- | --- | --- |
| | | |
| | | |
| | | |

---

## 5. What happens with the numbers

The numbers go into the report of this part and into the launch notes. They are **not** turned into
promises on the site: the site's own Known limits say what is slow and what is not, and the times
you measure here are the numbers behind those words.

Two things the owner will look at:

- **The 1 MB Markdown file.** The site's limit is 60 seconds and the file must read well under it.
  If it does not, that is a finding and it goes on the list of things to fix.
- **The two phones against each other.** The Edge 50 Pro is the fast phone and the Moto G60 is the
  slow one. If the slow phone cannot do something the fast one does in reasonable time, that is
  worth knowing before the launch, not after.

The times on the development machine are here for comparison: a 12 megapixel photo pair takes
**about 4 to 5 seconds** there, a 300-page Word file with one switch on takes **about 7.6 seconds**,
and the 1 MB Markdown file takes **about 9 seconds** to read. A phone is slower than the
development machine, and the Moto G60 is slower than the Edge 50 Pro. That is the whole point of
the test.

---

## 6. Two things to know before you start

- **The phone must not go to sleep.** Keep the screen on while you wait, or the browser may
  throttle the page and the time will be wrong. On both phones, set **Settings → Display → Screen
  timeout** to **5 minutes** (or more) before you start, and turn it back afterwards.
- **Use the same Wi-Fi for the phone and the computer** if you use the computer's address. If the
  phone is on mobile data, the computer's address cannot be reached.

If anything in this document does not work as written, write down what you did and what happened
instead, and send that with the tables. A step that does not work as written is a finding about the
site or the document, and it is worth as much as a number.
