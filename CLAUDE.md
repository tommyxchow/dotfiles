# dotfiles

Config repo. `./install.sh` symlinks files from here into their real locations on
every platform. See `README.md` for the full mapping.

## The check

**`./install.sh` is this repo's own check.** Run it from the permanent checkout
before calling a change here verified, and read its output: a `WARN` line is a
failing check, and a `NOTE` only says what this machine goes without. It
repoints the machine's live links, so never run it from a worktree: wait until
the changes reach the permanent checkout, then install there. A session that
pushed from a worktree does both itself: `git -C ~/Developer/dotfiles pull --ff-only`,
then `./install.sh` there. It checks mechanics, not judgment, so it never
substitutes for the review step in `.claude/CLAUDE.md`.

## CI

`.github/workflows/check.yml` runs the Node tests and every `*.test.sh`
suite on a macOS and a Windows runner on each push to `main`, and on demand
from the Actions tab. It is where a change first meets bash 3.2 and zsh, so
it stands in for my work Mac. It doesn't run the installer, so the check
above still gates a change. A push here is watched like any other, as the
global push rule says. A job takes about eight minutes on
macOS and 13 on Windows (measured 2026-12-21). Windows takes about 25
when the push changes `plugins/tc/skills/hq/`, the sidebar's `finish.mjs`,
`joined.mjs`, `let-finish.mjs` or `asks.js`, `check.yml`, or `shell-words.jq`, since only
then do four slow `hq` suites, `finished-workers`, `hq-wait`, `save-close`, and
`hooks`, run there. `push-watch main` pushes and watches in one go. Its default
25-minute deadline is too short for those pushes, so give them
`push-watch main 2400`. CI runs only
on `main`, so a push to any other branch here ends in `NO RESULT`. A run started
by hand runs everything on both.

Before a push, run the Node tests and shell suites that cover the changed files;
a session landing several branches runs every Node test once. Hold the push
while `main`'s last finished run is red, unless the push fixes it. A run that
failed only because GitHub had no machine free doesn't count as red.

A suite that fails on one runner only is a platform bug, not a flake, so fix
it. A Node test that can't be fixed yet is marked `todo` with its reason, as
`invariants.test.mjs` does. The shell suites have no such marker, so a shell
case is fixed rather than wrapped in a platform check, and a suite never
skips on one runner to hide a failure. The four `hq` suites above skip on
Windows only because nothing they read changed.

## Personal first, work compatible

Everything in this setup has to work when I am alone in a repo with no ticket,
no PR template, and no review bots, and still hold up in a team repo that has
all three. This repo is public, so nothing here names an employer, an internal
repo, or a work-only tool.

## Works with or without HQ

Every mod, script, and skill here works in a plain single session as well as
under HQ, and nothing depends on HQ running.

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
  if not", and I veto after reading it. Still asked first: anything hard to
  undo or outside the repo, spending, billing, or a paid resource, deletions,
  posts, reversing something I chose, a change to how I use something daily,
  a new dependency, and a new hook, script, or always-loaded rule, which waits
  until its problem has shown up twice.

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
