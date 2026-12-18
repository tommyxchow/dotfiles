# Changing a Herdr mod

Verdict: nothing for you; a session reads this before it changes a mod under `herdr-app/mods`.

- **Trying a mod in the dotfiles repo happens in a private window, never mine.** Run `herdr-app/try.sh up <dir> <mod folder>` with a folder in your scratchpad: it copies my Herdr home there once, puts the mod over its installed copy, and opens a second window. Then `try.sh wait <dir>` returns once that window answers and fails on a mod error, and `try.sh shot <dir> <file>` saves a frame once it has stopped changing, so neither needs a sleep. Rerun `up` after each edit, since the copy is the reload and it fails when Herdr's check on the mod does, send other window commands with `HERDR_APP_HOME=<dir>/home herdr-app`, and finish with `try.sh down <dir>`. The window opens on one of my spaces, so give the mod something to show in a space of its own with `hc run --bg --no-notify --cwd <demo folder> --label herdr.space=sp-<slug>-<unix time>` and `space.select` it there; that terminal is in the shared core and shows in my window too, so `hc kill` and `hc rm` it when you're done.
- **`herdr-app/mods` are Apache-2.0 copies of Herdr's own mods.** Keep each
  header's list of what tc changed current, since it is the license's notice
  and what resync diffs against. A badge change goes in
  `herdr-app/badge.mjs`, which both of `tc-side`'s lists run.
