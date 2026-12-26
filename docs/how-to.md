# How to: set up, run, fix and publish

A step-by-step cheat sheet. Type each command in a terminal opened **in the project folder**
(in VS Code: *Terminal → New Terminal*). Wait for each command to finish before typing the next.

- Repository: https://github.com/kfir2k/dnd5e-react
- Live site: https://kfir2k.github.io/dnd5e-react/

---

## 1. Set up from zero (new computer)

Do this once per computer.

**Install the tools**

1. **Node.js**: download the LTS version from https://nodejs.org (22 or newer) and install it with the defaults.
2. **Git**: download from https://git-scm.com and install it with the defaults.
3. (Optional) **VS Code**: https://code.visualstudio.com

Close and reopen the terminal after installing, so it finds the new tools.

**Tell Git who you are** (once per computer)

```
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
```

**Download the project**

```
git clone https://github.com/kfir2k/dnd5e-react.git
```

Copies the whole project from GitHub into a new folder called `dnd5e-react`.

```
cd dnd5e-react
```

Moves the terminal into that folder. (Or open the folder in VS Code and use its terminal.)

```
npm install
```

Downloads the libraries the project needs into `node_modules/`. Takes a minute.
Run it again whenever `package.json` changes.

You are ready. Go to step 2.

---

## 2. Run it on your computer (and debug)

```
npm run dev
```

Starts a local copy of the site. It prints an address, usually **http://localhost:5173**. Open it in your browser.

- Every time you save a file, the page updates by itself.
- **Debug:** press **F12** in the browser.
  - **Console** tab: errors appear here in red.
  - **Sources** tab: open a file (Ctrl+P, type its name, e.g. `CombatPage.tsx`) and click a line number to put a
    breakpoint. The app pauses there next time that line runs.
- **Stop it:** click in the terminal and press **Ctrl+C**.

The local copy has its own saved characters, separate from the live site. To move one across, use
**Settings → Export** in one and **Import** in the other.

**Optional: try the real published version locally**

```
npm run build
npm run preview
```

`build` makes the exact files that go online (into `dist/`); `preview` serves them at **http://localhost:4173**.

---

## 3. Check your fix before uploading

```
npm run check
```

Runs the same checks GitHub runs: type errors, code style, and unit tests. If it fails, the site will **not** publish,
so fix the errors it prints first.

If it only complains about formatting (spaces, quotes, line breaks), this fixes it automatically:

```
npm run format
```

---

## 4. Upload your fix (this also publishes it)

```
git status
```

Shows which files you changed. Nothing is changed by this command; run it any time.

```
git add .
```

Marks all your changed files to be saved. (The dot means "everything in this folder".)

```
git commit -m "Fix spell slot count for Warlock"
```

Saves a version on your computer, with a short description of what you changed.
Nothing is online yet.

```
git push
```

Uploads your saved versions to GitHub. **Pushing to `main` publishes the site automatically.**

That's it: `add` → `commit` → `push`.

**Has a player got the new version?** Compare the last line of **Settings** on both devices, for example
`Version 2.0.0 · build 52`. The higher build is the newer one. If theirs is lower, they close the binder and
open it again (twice, if the first time only downloaded it).

### Or use the buttons in VS Code

The **Source Control** panel (the branch icon on the left bar, or **Ctrl+Shift+G**) does the same thing without typing:

| In the terminal | In Source Control |
| --- | --- |
| `git status` | The **Changes** list. Click a file to see exactly what changed (old on the left, new on the right). |
| `git add .` | Hover **Changes** and click **+** (or **+** on a single file to add just that one). |
| `git commit -m "…"` | Type the description in the **Message** box at the top, then click **✓ Commit**. |
| `git push` | Click **Sync Changes** (or **⋯ → Push**). |
| `git pull` | **Sync Changes** also pulls first, or **⋯ → Pull**. |
| `git restore <file>` | The **↶** (Discard Changes) icon on a file. Cannot be undone. |

If you click **Commit** without adding anything first, VS Code asks whether to add all changes. Answering **Yes**
is the same as `git add .`.

---

## 5. Watch it publish

1. Open https://github.com/kfir2k/dnd5e-react/actions
2. The top row is your push. 🟡 = running, ✅ = published, ❌ = failed.
3. It takes about 2–3 minutes. Then open https://kfir2k.github.io/dnd5e-react/
4. An installed copy (home screen app) updates itself the next time it is opened; close and reopen it if you still see
   the old version.

**If it failed (❌):** click the row, then the red job, then the red step. The error is at the bottom.
Run the same command on your computer (`npm run check`, `npm run build`…), fix the problem, then do
`add` → `commit` → `push` again. The live site keeps the last good version until then.

---

## 6. Handy extras

| Command | What it does |
| --- | --- |
| `git pull` | Downloads changes from GitHub (e.g. made on another computer). Do this before you start working. |
| `git log --oneline` | Lists saved versions, newest first. |
| `git restore <file>` | Throws away your unsaved changes to one file, back to the last commit. Cannot be undone. |
| `npm run e2e` | Browser tests (run `npm run build` first). GitHub runs these too. |
| `npm run i18n` | Checks the Hebrew translations. GitHub runs this too. |

**`git push` says "rejected … fetch first"?** GitHub has changes you don't have yet (for example, you edited a file on
the website). Run `git pull`, then `git push` again.
