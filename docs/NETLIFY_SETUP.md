# Putting DiffDoc online with Netlify

**What this is:** the steps to follow, in order, to put DiffDoc on the internet with
Netlify. It is written for someone who does not work with this kind of thing. Follow it
top to bottom.

**How long:** about 15 minutes, most of it waiting for the build.

**What you need:**

- your GitHub account, with the DiffDoc repository in it (it is already there:
  `github.com/riuuuuuuuuuuuuuuuuuuuuuuuuuuuuuu/diffdoc`);
- the Netlify account (step 1 makes it);
- a browser.

**One rule that matters:** **never type a password, a token or a key into a chat, a message
or a document, and never send one to anybody.** If Netlify ever asks you for a key, you put
it into Netlify's own settings page yourself, in your own browser, and you tell nobody.
Nobody here will ever ask you for one, and you will never need to send anything to anybody
for DiffDoc to go online.

---

## Before you start: the repository has to be on GitHub

It is. The repository `diffdoc` is already on GitHub, and the file `netlify.toml` (the
build settings, which are in the repository already) tells Netlify what to build and what
to publish. You do not have to type any of that in. You only have to check that Netlify
found it (step 4).

---

## Step 1: make the free Netlify account

1. Open **app.netlify.com** in your browser.
2. Click **Sign up** (or **Log in**, if you have an account already).
3. On the page that comes up, click the **GitHub** button. Netlify will ask you to sign in
   to GitHub and to allow Netlify to see your account.
4. Choose the GitHub account that holds DiffDoc and click **Authorize Netlify**.
   - **What you will see:** GitHub's own page, with the name of Netlify on it and the
     permissions it asks for (your repositories and your email). Click **Authorize**.
5. Netlify asks for your **name** and asks whether you want to hear from them by email.
   Fill in the name, answer the email question however you like, and continue.

**You are now logged in to Netlify.** You should see a mostly empty page with a button
that says **Add new site**.

---

## Step 2: start the import

1. Click **Add new site**.
2. Click **Import an existing project**.

**What you will see:** a list of places a project can come from (GitHub, GitLab,
Bitbucket, and a way to upload a folder). The GitHub button is there.

---

## Step 3: choose the DiffDoc repository

1. Click **GitHub**.
2. Netlify shows your GitHub repositories in a list.
   - **If DiffDoc is not in the list:** that means Netlify cannot see that repository yet.
     Click the link that says something like **Configure access** or **Only select
     repositories**, find **diffdoc**, and turn it on. Then come back to this step.
3. Click **diffdoc**.
   - **What you will see:** the repository's name, its owner, and the folder that holds the
     website. It should say the branch is **master**.

---

## Step 4: check that Netlify read the build settings

**What you will see:** a page called something like **Deploy settings** (or **Configure a
site**). It has boxes for:

- **Branch to deploy** — it should say **master**. Leave it.
- **Build command** — it should already hold our long command, which starts with
  `npm ci --include=dev` and ends with `node scripts/check-release.mjs`.
- **Publish directory** — it should say **apps/web/dist**.
- **Environment variables** — leave it empty. **DiffDoc needs no secret of any kind to
  build.** Do not put anything in there.
- **Deploy settings**, where the **Visibility** is chosen — leave it as it is for now; the
  private beta is arranged later, in the launch (Part I).

**If the Build command or the Publish directory box is empty**, Netlify did not find the
`netlify.toml` file. It happens when the repository does not have that file yet. Two
things to do, in this order:

1. Copy these two lines exactly, into the empty boxes:

   ```
   Build command:    npm ci --include=dev && node scripts/fetch-pdf-font.mjs && node scripts/fetch-ocr-model.mjs && npm run build && node scripts/check-release.mjs
   Publish directory: apps/web/dist
   ```

2. If the boxes cannot be filled in (they are greyed out), the repository does not have the
   file yet. Tell the person who works on DiffDoc, and the file will be added; then start
   again from step 1. The file is called `netlify.toml` and it sits in the top folder of
   the repository, next to `package.json`.

**Also check:** there is a line under the settings that says the site will be built with a
Node version of **22.23.2**. Nothing to do there.

Then click the big button **Deploy site**.

---

## Step 5: wait for the build, and find the site's address

**What you will see:** a page that says **Deploy log** (or **Build log**) and shows the
build running. It takes a few minutes. The lines you will see are ours:

```
added 186 packages, and audited 189 packages in 17s
.../answer-key/.cache/pdf-font/NotoSans-Regular.ttf: 431,364 bytes
.../answer-key/.cache/ocr/eng.traineddata.gz: 10,923,060 bytes
✓ built in 2.85s
The built site holds all four fetched files, with the bytes the fetch scripts checked:
  - tesseract/eng.traineddata.gz: 10,923,060 bytes (the English reading model of the scanned pages)
  - tesseract/LICENSE.tessdata: 691 bytes (the licence of the reading model ...)
  - fonts/NotoSans-Regular.ttf: 431,364 bytes (the font of the PDF report (Noto Sans Regular))
  - fonts/OFL-NotoSans.txt: 4,396 bytes (the licence of the report's font ...)
```

**When the build is finished, the page says "Site deployed" (or shows a green tick) and
gives you the site's address**, something like:

```
https://diffdoc.netlify.app
```

(the middle part is whatever name Netlify gave it; it can be changed later).

**To find that address again:** in Netlify, click **Sites** in the left-hand menu, click
**diffdoc**, and the address is at the top of the site's page. The same page has the
buttons **Site configuration** and **Domain settings** (where the name can be changed).

**Two things worth a look before you go on:**

1. Open the site's address in a new tab. The DiffDoc home page should come up: the
   headline, the two file boxes and the blue **Compare Files** button.
2. Compare two small text files to see it work. Any two `.txt` files will do.

**If the build says it failed**, read the last lines of the log:

- If the last lines are about the **font** or the **reading model**
  (`The release check failed: ... fonts/NotoSans-Regular.ttf is missing`), the build
  fetched the files wrong or not at all. Send those last lines to the person who works on
  DiffDoc; the fix is in the repository, not in your account.
- If the last lines mention the **Node version**, tell the same person. The version is
  pinned in `netlify.toml`; the fallback is to set it to `22`.

---

## Step 6: the preview of every change

From now on, every change that is pushed to a branch gets its own address, without
anything to do:

- Netlify builds every push that is not the production branch and gives it a **deploy
  preview** address, something like `https://deploy-preview-12--diffdoc.netlify.app`.
- To find them: in Netlify, open **Sites**, click **diffdoc**, and open the **Deploys**
  tab. Every build is a line there, with its address, and the ones that are not the
  production deploy say **Deploy preview**.
- On a pull request, the preview also appears on the pull request's own page in GitHub,
  under the checks at the bottom (as **netlify/deploy-preview**), if the GitHub app is
  allowed to write on the pull requests.
- The **production site** (the address from step 5) is rebuilt every time the **master**
  branch changes.

Every one of these builds runs the same gate as the production build: if the report's
font or the reading model is missing, the build fails and nothing is published.

---

## Step 7: send the site's address back

**When the first deploy is done, send the site's address back** (for example
`https://diffdoc.netlify.app`), as a message, and nothing else. **No key, no password, no
token with it.** The address on its own is enough.

The live checks then run against the real site: the security header is proved on the live
site (not only in the preview), a pair is compared there, all four exports are made there
and a scanned page is read there. That is the next part of the work, and it needs nothing
from you while it runs.

---

## How to see in GitHub that the check ran

Every push and every pull request runs the check automatically (the typecheck, the tests
and the answer key). To see it:

1. Open the repository on GitHub.
2. Click the **Actions** tab (it is in the bar under the repository's name, next to
   **Issues** and **Pull requests**).
3. You see a list of runs. The newest one is at the top.
   - **What a good run looks like:** a green tick next to the word **Check**, and the
     words **Typecheck, tests and the answer key**. Click it to see which steps ran.
   - **What a bad run looks like:** a red cross. Click it and the red step says what
     failed; the last lines are copied into the page. Send that to the person who works
     on DiffDoc.
4. A **yellow** circle means the run is still going.

There is also a **nightly** run in the same tab: it starts by itself at 2 a.m. (Indian
time) and does the slow checks (the browser checks and the stress suite). It is there so
that a fault is found overnight rather than on the day of the launch. A red cross in a
nightly run is not a hurry: it is written down and looked at.

**The green tick on a pull request** is what says the change is good to merge. GitHub
also shows it on the pull request's own page, next to the checks at the bottom.

---

## If something goes wrong

| What you see | What it means | What to do |
| --- | --- | --- |
| **Deploy settings** shows no build command | Netlify did not read `netlify.toml` | Step 4 explains what to do |
| The build fails with **"The release check failed"** | The font or the reading model was not fetched | Send the last lines of the log |
| The build fails with a **Node version** message | The pinned Node could not be installed | Send the last lines of the log |
| The site opens but says **404** | The publish directory is wrong | Check that it says `apps/web/dist` (step 4) |
| The site opens and the file boxes do not work | The build was not the one we wrote | Check the build log for our four lines (step 5) |

**Nothing in this guide asks you for a secret, and nothing you do here needs one.**
