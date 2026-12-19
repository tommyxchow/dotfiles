# Changing a Herdr mod

Verdict: nothing for you; a session reads this before it changes a mod under `herdr-app/mods`.

- **Trying a mod in the dotfiles repo happens in a private window, never mine.** Run `herdr-app/try.sh up <dir> <mod folder>` with a folder in your scratchpad: it copies my Herdr home there once, puts the mod over its installed copy, and opens a second window, minimized and without focus on Windows (for what pauses while hidden, like the sidebar's Spaces list, run `down` and then `up` with `TRY_SHOW=1`). Then `try.sh wait <dir>` returns once that window answers and fails on a mod error, and `try.sh shot <dir> <file>` saves a frame once it has stopped changing, so neither needs a sleep. Rerun `up` after each edit, since the copy is the reload and it fails when Herdr's check on the mod does, send other window commands with `HERDR_APP_HOME=<dir>/home herdr-app`, and finish with `try.sh down <dir>`. The window opens on one of my spaces, so give the mod something to show in a space of its own with `hc run --bg --no-notify --cwd <demo folder> --label herdr.space=sp-<slug>-<unix time>` and `space.select` it there; that terminal is in the shared core and shows in my window too, so `hc kill` and `hc rm` it when you're done. Tabs are shared the same way, so show a mod that is a tab by naming it in the `main` block of the private `layouts/tc.json` (without the `pane_gaps` option, which needs terminals there), never with `tab.new`.
- **`tc-docs` is ours from scratch, so nothing in Herdr replaces it.** It is the Docs page
  and its sidebar row: `docs.js` reads a doc, `store.js` finds the files and remembers
  what was read, and the folders it lists are at the top of `store.js`.
- **Our mods look like one set, and Docs is the look I like.** Take sizes, spacing, rows,
  corners, hover and icons from `tc-docs` and `herdr-app/shared`, and every color from
  Herdr's theme, so a mod follows when Herdr's own design changes. When two mods need the
  same part, move it to `shared`. A design of my own for all of Herdr is a later idea.
- **Herdr stops a draw that runs too long.** The page then shows "This view could not be
  re-rendered", while `herdr-app status` still lists no errors, so read the photo. Herdr's
  script engine is far slower than Node, so time heavy work in the window, and do work over
  every doc or file once, not on each draw.
- **The Node tests stand in for Herdr without its layout or time limit.** So before a push,
  open the change in the window the way I'd meet it: a first open, before anything has been
  measured, and my real docs or a real repo, not only a short sample.
- **Herdr's border color is see-through.** A line drawn over another comes out stronger than
  a single one, so draw each edge the same number of times all the way around.
- **The other `herdr-app/mods` are Apache-2.0 copies of Herdr's own mods.** Keep each
  header's list of what tc changed current, since it is the license's notice
  and what resync diffs against. A badge change goes in
  `herdr-app/badge.mjs`, which both of `tc-side`'s lists run.
