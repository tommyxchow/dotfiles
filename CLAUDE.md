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

**Under HQ, a quick change gets its review from HQ**, which has what landed read
together every few hours, so its worker starts none. A careful one still has its
own before the push. The `Checked:` line says which it was.

## CI

A new check starts on manual runs, and joins pushes or a schedule after three green runs in a row on `main`.

`.github/workflows/check.yml` queues every push to `main` for Windows. The
running suite finishes and only the newest push waits. It runs every test
in parts side by side, which take about as long as each other. When one regularly takes twice
as long as the rest, `node .github/github-tests.mjs seconds` measures the tests again. Neither workflow runs the installer. CI runs only on `main`, so a push to any other
branch here ends in `NO RESULT`.

`mac.yml` and `empty-room.yml` run on the latest `main` a few times a day.
Before I sync at work, HQ dispatches `mac.yml`, `empty-room.yml` and
`mac-window.yml` on `main`, one Mac workflow at a time. Confirm all three
and `check.yml` passed on the exact commit I'm taking. Dispatch `check.yml`
too if it was replaced. If `main` moved, line up the runs again on the new
tip. A cancelled run proves nothing. On the first failure,
list the commits since that workflow last passed on `main` and send the failing
step and run to the session responsible. If it has closed, HQ assigns the fix.
For a screen, `herdr-app/photos.sh mac <screen>` has the real
window there photographed, as every screen is each night. When GitHub
has no Mac free, the run calls itself off and counts as nothing: never rerun it
or wait for it.

Before a push, commit and then run `.github/linux-tests.sh changed`. It runs the
Node tests and shell suites that cover the changed files on GitHub's free
computers. A change under `.claude/hooks` also runs all hook tests on one
Windows runner there, even for a Windows-only fix. A test file the push adds or
edits runs on a Windows runner there too, and so do three quick tests that use a
test helper it changes, as far as they fit in the time. When more changed than fits in its time, it runs every test by itself and says so.
Run it once per push, beside your own look. After a rebase without a conflict that brought in none of the files you changed, run only the test files you touched again and push: CI runs them all. It also fails when a JS
file isn't formatted, which `.github/bun.sh fmt` fixes, or when the linter, or
the type check of Herdr's pages, finds a bug. The commit goes to a branch there that's deleted right after, once the
leak check has read it. When it can't use GitHub, it stops and says why: run the
one or two test files you touched with `node --test`. `.github/linux-tests.sh here changed` runs eight test files at once on
this computer and slows every other session, so it's only for when GitHub stays
down, or in a fork. If hooks changed, also run
`.github/run-tests.sh hooks` on Windows. For a Windows-only change outside those
hooks, run `.github/run-tests.sh changed` instead, which stays on Windows. A
session landing several branches runs every Node test once, with
`.github/linux-tests.sh node`. Hold the push while `main`'s last finished run is
red, unless the push fixes it.

A suite that fails on one runner only is a platform bug, not a flake, so fix
it. A Node test that can't be fixed yet is marked `todo` with its reason. The
shell suites have no such marker, so a shell case is fixed rather than wrapped
in a platform check, and a suite never skips on one runner to hide a failure.

## Personal first, work compatible

Everything in this setup has to work when I am alone in a repo with no ticket,
no PR template, and no review bots, and still hold up in a team repo that has
all three. This repo is public, so nothing here names an employer, an internal
repo, or a work-only tool. Quote me only about the work in this repo.

## Works with or without HQ

Every mod, script, and skill here works in a plain single session as well as
under HQ.

## Sessions do the work

I use this repo only through agent sessions. The installer does or checks
whatever is mechanical, and a playbook tells the session to do everything else.
Don't write a step for me to run by hand; when only I can do it, like a sign-in
or a paste into a web app, say so in the close.

## Playbooks

- **This computer catches up with the repo** when I say `resync`, or
  to update, sync or catch up this machine, read `docs/resync.md` and follow
  it. It pulls first and is then read again, since the copy here can be weeks old. Refreshing a
  product repo is the `refresh` skill, and there resync means only a `git pull`.
- **Audit**: when I say audit the setup, meta review, optimize my workflow, or
  self review, read `docs/audit.md` and follow it. It proposes changes and waits.
- **Model table**: when I ask to check or refresh the models, for all work or one
  kind like 3D, say a model is out or I got another subscription, or name a
  model to use or stop using on this computer, read `docs/models.md` and follow
  it. The table is `.claude/references/models.md`.
- **Rule changes travel between work and here** when I say
  `upstream note`, sync from personal, or upstream from work, or paste an
  `UPSTREAM NOTE`, read `docs/upstream.md` and follow it. In the work fork, a sync or resync that names dotfiles or my personal repo as the
  source is `sync from personal`, not a resync.

## Read first

- **Before changing `.claude/settings.json`, a plugin, a model setting, or a hook, read `docs/decisions.md`.**
- Read it too before adding, installing, or renaming a skill or agent, changing
  a skill's frontmatter, `opencode/cli.json`, `vscode/`, Herdr config, or a
  theme, or cutting a line of the global file that looks like a duplicate or out
  of place.
- Before changing anything in Herdr's panels (`herdr-app/mods`), read `docs/herdr-ui.md`. It's short, and names the one part of the guide to read.
- Before proposing a change to this setup, read "Rejected, don't propose again"
  in `docs/audit.md`.
- When a Communication or External writing rule changes in `.claude/CLAUDE.md`,
  mirror it in `.claude/CLAUDE.web.md` if it applies to chat, and keep that file
  under 4000 characters.

## Gotchas

- **Edits are live on save.** `~/.claude/settings.json` and `~/.claude/CLAUDE.md`
  link here. The latter is global; repo rules go in this file. Claude Code
  defaults like `/model` and `/effort` often explain a dirty settings file.
  Read the diff and decide what belongs here. `git checkout` undoes the
  live setting too.

- **Anything that learns from past work stays current.** It weighs recent
  work most and adapts to model or setup changes without edits. On a new
  computer it starts empty and says so or stays quiet until it knows enough.
  It checks predictions against results and stops showing unreliable ones.

- **Build first and I veto after (kept 2026-12-13).** Live edits alone
  don't need a branch, worktree, or PR.
  For reversible changes like rewording a global rule, a warning-only
  installer check, a reference file, a skill or how HQ reports, build,
  push to `main` and quote the change word for word in the close under
  "Built this way, say if not". Still asked first: the global ask
  list, deletions, posts, and a new hook, script, or always-loaded rule, which
  waits until its problem has shown up twice. A script or rule the retro
  recommends needs no asking. For a rule alone, a lasting preference I state
  counts as my yes on the first mention.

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
