# Changes and Files

Code on screen, which files of a pull request to read first, and its report. A page of [Herdr's guide](../../docs/herdr-ui.md).

- **Which files to read first comes from `shared/focus-files.js`**: a review's `read-first.md` in `~/docs`, then the list in the description, whose form the `pr` skill holds, then plain rules. What nobody reads, like a lockfile, is told in `shared/focus-noise.js`, and what always stays, like a sign-in, in `shared/focus-sensitive.js`. A list is someone else's words, so its paths are only compared with the changed files.
- **Code you read in Files is drawn by us, and Herdr's code box is there only while you type** (`mods/tc-files/code-view.js`), since that box shows
  nothing between or beside its lines and never says how far it's scrolled. Anything beside a letter goes in `piece` there, and anything under a line in
  `setUnder`. It breaks lines where the box does (`code-lines.js`), and `code-place.js` works out where the box has scrolled to from what it hears of the
  wheel, presses and the caret. After a Herdr update, scroll halfway down a wrapped file, press the pencil and Done, and compare the three photos: a row that
  moved means one of the box's rules changed. A mouse's wheel counts in lines, `delta_lines`, and the pixels beside it aren't the box's.
- **The colors in a doc's code are our own drawing over Herdr's text**, since a mod can't color part of a `TextView`. `shared/code-colors.js` makes
  Herdr's letters see-through and draws colored ones in the same places, so selecting, finding and commenting still work on Herdr's. It wraps lines
  by the same rules as Herdr, and at every zoom, as Herdr's code doesn't grow with the window. After a Herdr update, compare a wrapped block with and
  without the colors: letters that moved mean its rules or spacing changed. `shared/syntax.js` finds the words, for Files and Changes too.
## The report on a pull request

Changes shows one screen that explains a pull request: what it does, how risky it is and why, and a map of its parts. A session writes the words, and nothing starts one until you press **Write a report**.

- `plugins/tc/skills/tldr/references/report.md` says how to write it. `report.mjs` beside that skill gives the session git's own list of files, and keeps its report only once it passes.
- `shared/report-file.js` is the file's shape and its checks: every changed file is in one part or left out, and the counts are git's. The script and the panel both use it, so a report that no longer matches says why and leaves the list of files up. It also says which parts later commits touched.
- `mods/tc-changes/report-view.js` draws it as items of Reader's page, and `report-map.js` works out the map.
- Reports are in `~/.local/state/tldr/reports/`, one for each pull request.
- While its session waits for you, the page says so in place of "Writing the report" (`STUCK` in `report-view.js`). At a question Claude Code asks before the first turn, like the one about a repo's `.mcp.json`, Herdr has no status for a session and leaves it out of `agents()`, so `isHeldUp` in `shared/waiting.js` tells it by its silence. Nothing answers that question but you.
