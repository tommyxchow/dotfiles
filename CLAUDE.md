# dotfiles

Config repo. `./install.sh` symlinks files from here into their real locations on
every platform. See `README.md` for the full mapping.

## The check

**`./install.sh` is this repo's own check.** Run it from the permanent checkout
before calling a change here verified, and read its output: a `WARN` line is a
failing check, and a `NOTE` fails nothing. It
repoints the machine's live links, so never run it from a worktree: wait until
the changes reach the permanent checkout, then install there. A session that
pushed from a worktree does both itself: `git -C ~/Developer/dotfiles pull --ff-only`,
then `./install.sh` there. It checks mechanics, not judgment, so it never
stands in for a review.

**A change HQ dispatched is reviewed after it's live.** It goes out once its
tests, its own look, and the local check pass, and HQ has what landed reviewed
every few hours. Still reviewed before the push: what could cost words or data,
a sign-in, a permission, privacy, a deletion, or a migration, what posts or
sends, and any change made without HQ. The `Checked:` line says which it was.

## Bun runs the scripts

Start a script here with `run-js <script>`, never with plain `bun`, which takes
in the `.env` files, `bunfig.toml` and `tsconfig.json` of the folder it's started in. Run a
test file with `bun test ./<file>`. What Herdr's panels start still runs on
Node, and `docs/decisions.md` says what else does and why, so what those use has
to work on both.

## CI

`.github/workflows/check.yml` runs every test on Windows on each push to
`main`, in parts side by side, the suites that cover the
push in the first, and the JS tests once more on Node. Neither workflow runs the installer. CI runs only on `main`, so a push to any other
branch here ends in `NO RESULT`.

`mac.yml` runs the same tests on a Mac once a night, and on a push that
changes a shell script, the installer, or a file of Herdr's whose test starts a
program of the Mac's own, which its `paths` list. Pushes close together take
turns, and only the newest waits. It's where a change first meets bash 3.2 and
zsh, so it stands in for my work Mac. Anything else is taken to work there, so don't start
this run for it. For a screen, `herdr-app/photos.sh mac <screen>` has the real
window there photographed, as every screen is each night. Add one of Herdr's files to `paths` when its test starts such
a program, not for how a panel looks there, which Windows tests too. When GitHub
has no Mac free, the run calls itself off and counts as nothing: never rerun it
or wait for it.

Before a push, commit and then run `.github/linux-tests.sh changed`. It runs the
JS tests and shell suites that cover the changed files on GitHub's free
computers in about a minute, which leaves this PC free. It also fails when a JS
file isn't formatted, which `.github/bun.sh fmt` fixes, or when the linter, or
the type check of Herdr's pages, finds a bug. The commit goes to a branch there that's deleted right after, once the
leak check has read it. When it can't use GitHub, as with uncommitted
edits or in a fork, it stops and says why. To run locally on purpose, use
`.github/linux-tests.sh here changed`. For a change to what a script does only on
Windows, run `.github/run-tests.sh changed` instead, which stays on Windows. A
session landing several branches runs every JS test once, with
`.github/linux-tests.sh node`. Hold the push while `main`'s last finished run is
red, unless the push fixes it.

A suite that fails on one runner only is a platform bug, not a flake, so fix
it. A JS test that can't be fixed yet is marked `todo` with its reason. The
shell suites have no such marker, so a shell case is fixed rather than wrapped
in a platform check, and a suite never skips on one runner to hide a failure.

## Personal first, work compatible

Everything in this setup has to work when I am alone in a repo with no ticket,
no PR template, and no review bots, and still hold up in a team repo that has
all three. This repo is public, so nothing here names an employer, an internal
repo, or a work-only tool.

## Works with or without HQ

Every mod, script, and skill here works in a plain single session as well as
under HQ.

## Sessions do the work

I use this repo only through agent sessions. The installer does or checks
whatever is mechanical, and a playbook tells the session to do everything else.
Don't write a step for me to run by hand; when only I can do it, like a sign-in
or a paste into a web app, say so in the close.

## Playbooks

- **Resync**: when I say resync, update this machine, sync this machine, or
  catch this machine up, read `docs/resync.md` and follow it. It pulls first and
  is then read again, since the copy here can be weeks old. Refreshing a
  product repo is the `refresh` skill, and there resync means only a `git pull`.
- **Audit**: when I say audit the setup, meta review, optimize my workflow, or
  self review, read `docs/audit.md` and follow it. It proposes changes and waits.
- **Upstream**: when I say upstream note, sync from personal, or upstream from
  work, or paste an `UPSTREAM NOTE`, read `docs/upstream.md` and follow it. In
  the work fork, a sync or resync that names dotfiles or my personal repo as the
  source is `sync from personal`, not a resync.

## Read first

- **Before changing `.claude/settings.json`, a plugin, a model setting, or a hook, read `docs/decisions.md`.**
- Read it too before adding, installing, or renaming a skill or agent, changing
  a skill's frontmatter, `opencode/cli.json`, `vscode/`, Herdr config, or a
  theme, or cutting a line of the global file that looks like a duplicate or out
  of place.
- Before changing a mod under `herdr-app/mods`, read `docs/mods.md`.
- Before proposing a change to this setup, read "Rejected, don't propose again"
  in `docs/audit.md`.
- When a Communication or External writing rule changes in `.claude/CLAUDE.md`,
  mirror it in `.claude/CLAUDE.web.md` if it applies to chat, and keep that file
  under 4000 characters.

## Gotchas

- **An edit here is live when it is saved.** `~/.claude/settings.json` and
  `~/.claude/CLAUDE.md` are links to the files in this repo. `.claude/CLAUDE.md`
  is global, so anything specific to this repo belongs in this file instead.

- **Slash commands write into the repo through those links.** `/model`, `/effort`,
  and anything else Claude Code saves as a default lands in
  `.claude/settings.json`, so a dirty settings file after a session is usually a
  preference a command saved, not an edit someone meant to keep. Read the diff
  and decide whether that default belongs in the repo. Discarding it with
  `git checkout` also undoes the live setting, since the two are one file.

- **Build first and I veto after (kept 2026-12-13).** An edit here goes live
  when it is saved, and that is still no reason for a branch, worktree, or PR.
  A change here that is easy to undo, like new wording for an existing rule in
  `.claude/CLAUDE.md`, an installer check that only warns, a reference file,
  a skill, or how HQ reports, doesn't wait on a question: it is built, pushed
  to `main`, and quoted word for word in the close under "Built this way, say
  if not", and I veto after reading it. Still asked first: the global ask
  list, deletions, posts, and a new hook, script, or always-loaded rule, which
  waits until its problem has shown up twice.

- **Flexible over strict (2026-12-15).** Prefer a default with room to bend
  over a freeze, a cap, or a hard gate, and keep a hard line only where the
  practice is well established and clearly recommended. Any rule here may be
  stale or making results worse without my noticing, so treat the rules as
  suspects too: a session that sees one cost more than it gives says which
  and why, and the fix is to cut or loosen it. Don't propose slowing harness
  work: weekday sessions here are for tinkering with this setup by choice,
  and product work happens on weekends and holidays. The checks that already
  exist stay.

- **Don't `git switch` the linked checkout under a running session.** A branch
  swap there rewrites the live config and skill files. Offer a worktree the
  global way instead.

- **Inside this checkout, user scope and project scope are the same file.**
  Claude Code reads `.claude/settings.json` here as project settings too, so
  install and uninstall plugins with `--scope user`. An uninstall with
  `--scope project` deletes the user-scope key as well; check
  `git diff .claude/settings.json` and put the key back by editing the JSON,
  never with `git checkout`, which would also discard other pending changes.
