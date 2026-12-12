# dotfiles

Config repo. `./install.sh` symlinks files from here into their real locations on
every platform. See `README.md` for the full mapping.

## The check

**`./install.sh` is this repo's own check.** Run it from the permanent checkout
before calling a change here verified, and read its output: it validates every
skill description against the 1024-character spec cap and `.claude/CLAUDE.web.md`
against grok.com's 4000-character limit and `.claude/CLAUDE.md` against its
byte budget, and reports every link target. It also warns when a
command-line tool the repo calls is missing, with the line that installs it
(the list is `machine-tools.sh`), when this machine's provider needs the
small models pinned, when its Herdr is older than the sidebar mods, when
Herdr's own check fails or warns on an installed mod, and when an edit has
joined a bullet or list step onto the line before it. A `WARN` line is a
failing check. A missing optional tool prints a `NOTE` instead, which only
says what this machine goes without.

It is a gate with side effects, since it repoints the machine's live links, so
it runs from the permanent checkout and never from a worktree.

It checks mechanics, not judgment. It cannot tell whether a rule is right or
whether two files now contradict each other, so it never substitutes for the
review step in `.claude/CLAUDE.md`.

## CI

`.github/workflows/check.yml` runs the Node tests and every `*.test.sh`
suite on a macOS and a Windows runner on each push to `main`, and on demand
from the Actions tab. It is where a change first meets bash 3.2 and zsh, so
it stands in for my work Mac. It doesn't run the installer, so the check
above still gates a change. A push here is watched like any other, as the
global push rule says. A run takes about a minute on macOS and five on
Windows, where `finished-workers.test.sh` alone takes three. A suite that
fails on one runner only is a platform bug, not a flake, so fix it. A Node
test that can't be fixed yet is marked `todo` with its reason, as
`invariants.test.mjs` does. The shell suites have no such marker, so a shell
case is fixed rather than wrapped in a platform check, and a suite never
skips on one runner.

## Personal first, work compatible

This is my personal setup. Everything in it has to work when I am alone in a
repo with no ticket, no PR template, and no review bots, and still hold up in a
team repo that has all three. A rule or skill that assumes a ticket exists, that
bots review every push, or that someone else reads the PR needs a solo path too.
This repo is public, so nothing here names an employer, an internal repo, or a
work-only tool.

## Sessions do the work

I use this repo only through agent sessions: I ask about it, or say resync,
audit, upstream note, or sync from personal. So a step belongs in one of two
places. The installer does or checks whatever is mechanical, and prints a
`WARN` a session can act on. A playbook tells the session to do everything
else, including what takes a lookup or a judgment call. Don't write a step for
me to run by hand; when only I can do it, like a sign-in or a paste into a web
app, say so in the close.

## Resync

When I say resync, update this machine, sync this machine, or catch this machine up: read
`docs/resync.md` and follow it. That playbook is repo-local, not a global skill.
In the work fork, a sync or resync that names dotfiles or my personal repo as
the source is `sync from personal` instead, under Upstream from work below.

Refreshing a **product** repo (packages, framework migrations, shadcn) is the
`refresh` skill. There, resync means only a `git pull`.

## Audit

When I say audit the setup, meta review, optimize my workflow, or self review:
read `docs/audit.md` and follow it. It proposes changes and waits. Also
repo-local.

## Upstream from work

When I say upstream note, sync from personal, or upstream from work, or paste
an `UPSTREAM NOTE`: read `docs/upstream.md` and follow it. In the work fork,
`upstream note` builds the note and copies it to the clipboard, and
`sync from personal`, or any phrase about catching the fork up with my
personal dotfiles repo, like sync from dotfiles or resync with dotfiles,
brings the fork up to date with this repo; here, a pasted note gets
imported. I say upstream only when I want a note. Ideas from my work fork arrive as reworded notes,
never patches, and nothing that names work gets committed here.

## Gotchas

- **Don't add `permissions.deny` or `autoMode` rules for destructive commands.**
  Auto mode already ships soft blocks that are better than anything written
  here: one rule names `rm -rf`, `git reset --hard`, `git clean -fd[x]`,
  `git restore .` and `git stash drop` plus the PowerShell, Python and Node
  spellings, another names force pushing and remote-history rewrites. Check
  `claude auto-mode defaults` before concluding something is missing.
  A `deny` rule matches a literal command prefix, so it covers one spelling and
  nothing else, and `Bash(git push --force*)` would also match
  `--force-with-lease` that restacking needs.
  The one `autoMode` entry is an `environment` note, kept with `"$defaults"`
  so the built-ins and their updates stay: worktrees under `~/.herdr/worktrees`
  belong to their repo. Don't name my GitHub account there as trusted source
  control, since on a work machine that would clear pushes of company code to a
  personal repo; the built-ins already trust the repo a session starts in. Turn
  down `/auto-mode-setup` and its "Teach auto mode" offer: it rewrites
  `environment` without `"$defaults"`, which replaces that entry and freezes
  the built-ins at today's text.

- **`~/.claude/settings.json` points to `.claude/settings.json`;
  `~/.claude/CLAUDE.md` points to `.claude/CLAUDE.md`.**
  The repo files are canonical: editing them updates the linked files on disk,
  though running sessions may need a reload or restart to load revised
  instructions. OpenCode 2 reads the global text through
  `~/.config/opencode/AGENTS.md` (installer link to `.claude/CLAUDE.md`). From
  v2.3.1 it falls back to `~/.claude/CLAUDE.md` when that link is missing, and
  reads a project `CLAUDE.md` only where no `AGENTS.md` sits beside it, so
  neither copy loads twice (checked in the v2.4.3 binary). In this repo the
  installer also links `AGENTS.md` to this file. Both links duplicate that
  fallback on current builds and stay for older ones. `.claude/CLAUDE.md` is global, so
  anything specific to this repo belongs in this file instead.

- **`claudeMdExcludes` in `.claude/settings.json` stops the global file
  loading twice.** A session started outside this checkout already has the
  global file through the home link, and the first file it reads in here
  loaded the repo's `.claude/CLAUDE.md` as a second copy, about 16,000 tokens
  (checked 2026-12-06 with a `claude -p` startup in a worktree: 77,967 tokens
  with two copies, 61,610 with one). Patterns match the absolute path by
  folder name: the first holds on any machine whose checkout is named
  `dotfiles`, the second for worktrees under `.../worktrees/dotfiles/<slug>/`,
  which is where Herdr puts them and every `hq` worker starts. A session
  started in this checkout loads one copy either way.

- **Slash commands write into the repo through that link.** `/model`, `/effort`,
  and anything else Claude Code saves as a default lands in
  `.claude/settings.json`, so a dirty settings file after a session is usually a
  preference a command saved, not an edit someone meant to keep. Read the diff
  and decide whether that default belongs in the repo. Discarding it with
  `git checkout` also undoes the live setting, since the two are one file.

- **Build first and I veto after, on trial from 2026-12-09 through
  2026-12-16.** An edit here goes live when it is saved, and that is still no
  reason for a branch, worktree, or PR. During the trial, a change here that
  is easy to undo, like new wording for an existing rule in
  `.claude/CLAUDE.md`, an installer check that only warns, or how HQ
  reports, doesn't wait on a question: it is built, pushed to `main`, and
  quoted word for word in the close under "Built this way, say if not", and
  I veto after reading it.
  Still asked first: anything hard to undo or outside the repo, money,
  deletions, posts, reversing something I chose, a change to how I use
  something daily, a new dependency, and a new hook, script, or
  always-loaded rule, which waits until its problem has shown up twice. My
  second veto ends the trial early; otherwise the 12/16 retro reports the
  count and I decide whether to keep it. Once it ends without my keeping it,
  wording for `.claude/CLAUDE.md` goes back to being pasted in the reply to
  wait for my pick, and this line goes back to its old title, "Show
  global-file wording first; commit the rest".
  Either way, an edit to a reference file or a skill is committed on `main`
  and quoted in the close.

- **Keep the Herdr desktop app near its defaults.** Don't add config or a mod
  for something I can toggle in the UI. Propose one only when it shows
  information I can't get otherwise, like CI in the sidebar badge.

- **Keep editor helpers in `vscode/`.** I still make rare manual edits and run
  the Flutter debugger, so formatters, linters, debug settings, and themes
  stay. Suggest a drop only for deprecated extensions, secondary AI tools, and
  stacks confirmed dead.

- **Theme taste.** Light backgrounds stay near-neutral white, dark ones
  near-black, and every ANSI slot has to be readable against its background.
  Tune the scheme I'm on before proposing another.

- **Settings key order.** Keep `.claude/settings.json` in the order Claude
  Code itself writes, and put a new key where it would.

- **Don't `git switch` the linked checkout under a running session.** A branch
  swap there rewrites the live config and skill files. Offer a worktree the
  global way instead.

- **Run the installer from the permanent checkout.** When working in a worktree,
  wait until the changes reach the permanent checkout, then install there.
  Installing from a worktree redirects the machine's live links into it.

- **Harness response-style defaults conflict, so `.claude/CLAUDE.md` overrides
  them rather than assuming them.** Claude Code's Default is not the short
  style, Concise is opt-in, and other vendors' models, which run in OpenCode 2,
  can default to terse answers. The
  `IMPORTANT: readable beats brief` line exists so a terse default does not
  win; don't prune it because
  the harness you are testing in already reads fine. Don't move the shared
  Communication rules into a Claude Code output style either: styles are
  Claude-only, so OpenCode 2 would lose them, and
  `keep-coding-instructions` defaults to false, so a style that forgets the
  flag strips coding instructions. `outputStyle` stays unset in
  `.claude/settings.json`.

- **`.claude/CLAUDE.web.md` is the web-chat twin of `.claude/CLAUDE.md`.**
  Nothing loads it: paste it by hand into claude.ai (Settings > Instructions
  for Claude) and grok.com (Customize Grok). When a Communication or External
  writing rule changes in `.claude/CLAUDE.md`, mirror it there if it applies to
  chat. Keep the file paste-clean: no header, no comments. **Hard cap 4000
  characters**, which is grok.com's limit and the tighter of the two; it
  truncates silently past that, so cut a whole rule rather than compressing
  sentences. The installer warns when the file goes over. It leaves out the
  literal-phrase rule on purpose and sets no persona anywhere, because I use
  chat to see each model's default style; an audit that finds those gaps is
  looking at a decision, not drift.

- **The chat file and `vet` set different bars for sources on purpose
  (2026-11-28).** The chat file researches by default and reads several
  independent sources, because chat is where I compare products and make
  picks. `vet` still settles a fact with one good source, since one
  version-matched official page is the right bar for a code fact and it
  already takes a second source for a recommendation. Making two sources its
  default was rejected. The search-tool line in both files names no tool, so
  a machine can use whichever one it has. A personal search server is added
  by hand on each machine and never by the installer or resync, since a work
  machine may not allow it. The chat file has no emoji rule, which keeps it
  under the cap.

- **The installer links first-party skills into `~/.claude/skills`.** Claude
  Code and OpenCode 2 both read that path. OpenCode 2 reaches them through
  its `/skills` picker. No build through v2.2.5 reads an
  `opencode/slash` key, so the skills carry none (2026-10-31). Do not copy
  those skills into `~/.config/opencode/skills`, do not enable `tc@chow` on a
  machine that ran the installer or install it on claude.ai (both copies would
  load; see the `tc` gotcha below), and do not install `mattpocock-skills` from
  the official marketplace (its `grill-me` collides with ours).

- **Claude Code and OpenCode 2 are the only harnesses (2026-12-01).** Claude
  models run in Claude Code, and every other model, like Gemini 4 Neon, runs
  in OpenCode 2. A rule that must never bend may also become a Claude Code
  hook, with its text kept for OpenCode.

- **`.claude/agents/reviewer.md` is the final review as a Claude Code agent.**
  The installer links it into `~/.claude/agents`. It fixes what the `review`
  skill otherwise asks the building session to remember: the session's model,
  `high` effort, the `review` skill preloaded, and no Edit or Write tool. It has no
  body on purpose, since a body would replace Claude Code's own system
  prompt. OpenCode 2 reads no such file, so the skill keeps the same asks in
  words. `.claude/agents/lookup.md` sits beside it for the global lookup list:
  read-only, no body, `model: haiku` at `high` effort, the level `hq` runs the
  cheapest model at. `.claude/agents/critic.md` is the cold look at a finished
  screen (2026-12-05): the session's model at `high` effort, read-only, no
  body. Its instructions live in `.claude/references/ui.md` under "Before a
  screen is done", which every screen task already reads, so a plain session
  and OpenCode 2 get the same pass in words. Both `lookup` and `critic` set
  `omitClaudeMd: true` (2026-12-06), which saves about 27,000 tokens a run in
  this repo: each takes everything from its prompt, and that `ui.md` section
  tells the caller to hand the critic the repo's instruction file when it
  holds the design language. The reviewer keeps the instruction files, since
  it checks the change against them. It is not a skill, since it only
  ever runs from that section, and it is not part of `uat`.

- **Keep shared skills portable Agent Skills** (`name` and `description`
  required). Claude Code-only `context` / `agent` / `background` are fine where
  a skill should fork, and `disable-model-invocation` is read by Claude Code
  and OpenCode 2 (from v2.2.5, checked in the binary), so a manual-only skill
  needs only that key. Whatever such a key enforces has to be written into the skill's own text as well, or
  it only holds where the key is read. Don't put `allowed-tools` on a shared
  skill.

- **Don't list harness-shipped review, cleanup, or audit skills** here or in a
  skill body; they arrive and get renamed release to release. Two cases cover
  it. A **name collision**, like the built-in `review` in Claude Code and
  OpenCode 2: Claude Code keeps `/review` as an alias of its bundled
  `/code-review`, and OpenCode 2 runs its own command before a same-named
  skill, so asking in words or `finalize` still reaches ours while typing `/review` is theirs or ambiguous. The name
  stays on purpose; renaming would touch every rule and phrase that routes to
  it. A **different name for stronger tooling**, like a paid cloud review:
  `.claude/CLAUDE.md` says ours run unless I name the built-in or it does
  something ours can't, and the `review` skill defers to tooling the repo
  itself configures. Ours stay because they are the only copies that work in
  both harnesses and read a repo's own rules first. The cloud review can
  be started from a script, but it bills per run, so no session starts it
  unasked.

- **`tc` stays in the marketplace catalog; do not install it on claude.ai.**
  The catalog entry serves machines that install the plugin instead of running
  the installer. On claude.ai the plugin only surfaces in chat; it
  does not update itself from GitHub (a snapshot there still served a retired
  skill two days after the pushes). `.claude/settings.json` keeps
  `syncClaudeAiSkills` and `syncClaudeAiPlugins` at `false` and
  `disableClaudeAiConnectors` at `true`. claude.ai's own skills (docx, pptx,
  xlsx, and the rest) cost about 2,700 tokens of descriptions in every
  terminal session and none is for coding; they still work on claude.ai and
  in the desktop app. A claude.ai plugin would sync down a stale copy, and
  the account's connectors (Google Sheets, Spotify, Claude Docs) would load
  their tools into terminal sessions. If `tc:`-prefixed skills or `tc@synced` show up, that key was lost
  and the plugin is installed on claude.ai: put the key back, uninstall the
  plugin there, and don't add a local override. Each terminal session would
  otherwise load a second, stale copy of the skills.

- **The `chow` marketplace resolves from GitHub's default branch, not this working
  tree.** That matters for machines that install `tc@chow`
  instead of running the installer. After changing `.claude-plugin/marketplace.json`
  or `plugins/tc/`: push, then `/plugin marketplace update chow`,
  `/reload-plugins`. Local edits to any skill under
  `plugins/tc/skills` are live through `~/.claude/skills` with no push.

- **Catalog entries for plugins in other repos need `source: url` with an
  `https://` URL, never `source: github`.** `extraKnownMarketplaces` is the
  exception, where `source: github` is correct and must stay. The Plugins
  section of `README.md` says why.

- **Emil Kowalski's skills come from his own marketplace as `emil@emilkowalski`.**
  Never vendor, copy, or edit them here, and don't wrap them in the `chow`
  catalog again. They stay on even though this machine rarely does UI work,
  because they are meant for the machines that do. Off but installed is the
  state not to go back to, since the skills then never load. OpenCode 2
  doesn't read Claude Code's plugins, so each machine's own
  `~/.config/opencode/opencode.jsonc` lists the marketplace copy Claude Code
  keeps, `"skills": ["~/.claude/plugins/marketplaces/emilkowalski/skills"]`.
  That file isn't in this repo, so the line is added by hand per machine.

- **Cloud sessions get Emil's and frontend-design's skills from the
  environment's setup script, not as plugins (2026-12-11).** Cloud sessions
  don't load user-scope `enabledPlugins`, by design, and the documented
  route, adding plugins on claude.ai, returns no plugins to cloud sessions
  ([anthropics/claude-code#92031](https://github.com/anthropics/claude-code/issues/92031)).
  Once that issue is fixed, setting `syncClaudeAiPlugins` to `true` in the
  setup script and dropping the links is the cleaner route, and it brings
  typescript-lsp too. Until then, the Default environment's setup script,
  which lives in claude.ai's environment settings and not in this repo,
  clones `emilkowalski/skills` and `anthropics/claude-plugins-official` and
  links their skill folders into `~/.claude/skills`. typescript-lsp doesn't
  load there. A cloud session with this repo attached also loads all three
  plugins from project scope (see the scope gotcha below), so it lists those
  skills twice, once plain and once as `emil:` or `frontend-design:`.

- **Two more outside skills are installed globally through `gh skill`:
  Vercel's `react-best-practices` and shadcn's `shadcn`.** Neither repo has
  a plugin. They live in `~/.claude/skills`, which OpenCode 2 reads too, and
  update on resync only after its Outside updates check, which also covers
  Emil's plugin; that's why his marketplace doesn't update itself. Never
  vendor them here. Chrome's `modern-web-guidance` was dropped on 2026-12-02,
  on my pick: its steps run `npx -y modern-web-guidance@latest` on nearly
  every HTML, CSS, or client-side JS task, so each use runs whatever npm
  published that day, which is the case Outside updates exists to stop, and
  the skill's pin covered only its local guide files. Don't reinstall it
  unless it can run from files the update check has read.

- **Two learning skills also come through `gh skill`, and they are
  manual-only:** DrCatHicks' `learning-opportunities` and Jane Street's
  `socratic-tutor`, started by typing `/learning-opportunities` or
  `/socratic-tutor <topic>`. Left alone, both would start themselves: the
  first offers an exercise after new files or a refactor, a question nobody
  answers in an unattended `hq` worker, and the second lists "teach me" as a
  trigger, which `.claude/CLAUDE.md` uses for something else. `skillOverrides`
  in `.claude/settings.json` sets both to `"user-invocable-only"`, which hides
  them from Claude without editing their files, so never vendor them to add
  `disable-model-invocation`. That key doesn't reach plugin skills, which is
  why `learning-opportunities` comes through `gh skill` and not its author's
  marketplace; her `-auto` plugin, which nudges after every commit, stays
  out too. OpenCode 2 has no manual-only setting, only a `deny` that also
  refuses to load the skill, so each machine's
  `~/.config/opencode/opencode.jsonc` denies both by hand, like Emil's line,
  and they run only in Claude Code. The first-party `learn` skill
  (2026-12-12) is the one for daily use: a paced topic session, a debrief
  of what agents shipped, or a long `deep` course, with takeaways in
  `~/learning/log.md` and course progress in `~/learning/deep/`. That folder
  stays outside this repo on purpose, since the repo syncs to the work fork.
  The two borrowed skills stay installed and untouched beside it.

- **The `gh`, `hc`, and `herdr-app` skills live in `~/.claude/skills`, not in
  this repo.** `gh` comes from `gh skill install`, and the other two from their
  binary's `--skill`, the copy bundled with the installed version,
  which resync rewrites after each update. `hc` and `herdr-app` print no
  frontmatter, so resync adds it. Do not vendor any of them into
  `plugins/tc/skills`, and do not also install them for opencode.

- **The hooks in `.claude/settings.json` are ours and stay.** The first
  `PreToolUse` entry, Bash only, runs `.claude/hooks/shell-parse-guard.sh`:
  it parses the command with `zsh -n` under Claude Code's shell options and
  blocks one that doesn't parse. With no zsh, as on Windows, or a Claude Code
  shell other than zsh, it lets everything run, so it only works on a Mac; a
  `bash -n` branch for Git Bash is a follow-up with no replay behind it yet.
  Its test is `bash .claude/hooks/shell-parse-guard.test.sh`. The same entry
  runs two more. `foreground-wait-guard.sh` blocks a foreground
  `gh run watch`, `gh pr checks --watch`, or `sleep` loop that can wait past
  60 seconds and says to rerun it in the background, which is the global
  "wait on a signal" rule as a check. It also blocks an `until` loop with
  `sleep` under a `timeout` of 30 to 60 seconds (2026-12-09), the one shape
  sessions used on 12/7 and 12/9 to chunk a long wait under the line; a
  `while` under the same timeout stays allowed until it shows up twice. `merge-guard.sh` reads the PR body
  before each `gh pr merge` and asks, never denies, when it names a
  migration, release step, data load, or Risk and rollback section, or when
  `gh` can't answer within 10 seconds. Both read their `jq` programs from
  `.jq` files beside them, with the shell parsing they share in
  `shell-words.jq`, because handing a long program to `jq` as an argument
  costs about 300ms in Git Bash. A false block sends a session into a retry
  loop, so a change to the wait guard reruns the replay over this machine's
  transcripts that it was tuned on (2026-12-09: 38 blocks in 13,558 distinct
  commands, 22 of them chunked `until` waits, all real waits but one
  self-contained 60-second repro), with `foreground-wait-guard.test.sh replay`.
  Their tests are the matching `.test.sh` files. The second entry runs `.claude/hooks/pnpm-guard.sh` before each Bash or
  PowerShell command: it blocks a bare `npm`, `npx`, or `yarn` where the nearest lockfile
  is `pnpm-lock.yaml` and allows `npm view`. The global pnpm line keeps the
  rule in words for OpenCode, which runs no such hook. Its test is
  `bash .claude/hooks/pnpm-guard.test.sh`. The same entry runs
  `.claude/hooks/push-guard.sh`, which blocks a `git push` that publishes
  the default branch by name from any terminal with an ancestor labeled
  `tc.agent=hq` or `hq-retired` (read with `hc ls`, since `hc get` marks a
  worker's news seen) and says to push `<sha>:<dest>`. Every guard reads its
  input with `cat`, since Git Bash has no `/dev/stdin` when Claude Code
  pipes it, and `stdin.test.mjs` feeds each one from node to check it blocks
  or asks. Its test is `bash .claude/hooks/push-guard.test.sh`. The
  `SessionStart` entry prints one line saying the session is in the Herdr
  desktop app when `HC_TERMINAL_ID` is set, which is how the first-turn rule
  fires (see the rejected list below). Its next two entries run
  `plugins/tc/skills/hq/session-start.sh`, which acts only in the terminal
  labeled `hq`. The fast one, with `notice`, tells HQ to Read its core after
  a compaction or resume, so a slow `--apply` can't time it out. The other
  runs `finished-workers.sh --apply` to end finished workers, unless the
  session isn't the one HQ recorded in its state folder, and warns about
  HQ's waits, unread closes, and board. The `Stop` entry saves each named
  desktop agent's last message for `hq` through `save-close.sh`, which
  also asks a worker HQ started, once, to resend a close that has no
  `Checks:` line or reply `interim`, never while the turn's own background
  commands or subagents still run, and records the commit such a worker's
  close names after `CI pending:` through `ci-pending.sh`, so HQ's wait
  watches that run instead of the worker, asking once when the close says CI
  is pending but names no commit in its folder; its test is
  `save-close.test.sh`. And
  `wait-guard.sh` tells HQ, and only HQ, to start its `hc wait --children`
  when a worker is working or a pushed commit's CI run is pending with none
  running, and names any unread close. It says nothing while every worker is
  idle and no run is pending, since the agents list shows a session holding
  a background command as waiting, and an idle HQ should read idle
  (2026-12-07). Both hq hooks always exit 0. Their tests are
  `finished-workers.test.sh` and `hooks.test.sh` in the same folder. The desktop app needs no hook of its
  own, since it reads Claude Code's status by itself. In `opencode/cli.json`,
  keep `"plugins": ["./tc-context"]`: it's ours, linked from
  `opencode/tc-context`, sets the desktop app's context labels for
  OpenCode 2, and saves an OpenCode worker's last reply for `hq`, which has
  no hooks there.

- **`herdr-app/mods` are Apache-2.0 copies of Herdr's own mods.** Keep each
  header's list of what tc changed current, since it is the license's notice
  and what resync diffs against. A badge change goes in
  `herdr-app/badge.mjs`, which both of `tc-side`'s lists run.

- **OpenCode 2 replaces the `cli.json` link when it saves a setting.** A
  toggle in its UI, like turning tabs on, writes a regular file over the
  installer's link. The installer's `BAK` line for that path is the sign:
  copy the backup's new settings into `opencode/cli.json` and rerun it.

- **Inside this checkout, user scope and project scope are the same file.**
  Claude Code reads `<project>/.claude/settings.json` as project settings, and
  here that is the file `~/.claude/settings.json` links to. So a session run in
  this repo also sees `enabledPlugins` at project scope, and the interactive
  `/plugin` menu records project-scope installs with this repo as `projectPath`.
  Install and uninstall plugins with `--scope user`. A `claude plugin uninstall
  --scope project` run here edits this same file and so deletes the user-scope
  key too; afterwards check `git diff .claude/settings.json` and put the key
  back by editing the JSON, never with `git checkout`, which would also discard
  any other pending settings change.

- **The two Next.js lines stay in `.claude/CLAUDE.md`.** An audit proposed
  moving them to next-template's AGENTS.md, since a stack rule in a
  global file looks out of place. Rejected: tommychow.com and next-template
  are Next.js, globals are the source of truth, and the security line guards
  a bug class that is costly to miss. Don't propose the move again.

- **Models are set by alias, and effort stays at each model's default, except Opus 5.5 at `high`.**
  `model` is `opus`, the one model every plan and
  machine of mine has. Fable leads Artificial Analysis (checked 2026-11-09), but
  it sits outside the Pro plan, takes at most half of Max's weekly limit, and
  a work machine may not have it at all, so it is never the saved default.
  On a plan that includes it, start the session with `claude --model fable`,
  not `/model fable`, which saves it into this file. `advisorModel` stays unset, which
  turns the advisor off: my choice (2026-10-30), since it slowed sessions
  down for little gain over Opus alone. Aliases follow the newest release of each family, so a new model
  needs no edit here. Pin a version or add a suffix like `[1m]` only when the model docs
  say the bare alias falls short. They do on Amazon Bedrock and Google
  Cloud's Agent Platform, where `sonnet` and `haiku` resolve to the 4.5
  models (checked 2026-11-15), so a machine on one of those pins
  `ANTHROPIC_DEFAULT_SONNET_MODEL` and `ANTHROPIC_DEFAULT_HAIKU_MODEL` in its
  own settings, and the installer warns when they are missing. The one saved
  effort is `modelSettings.claude-opus-5-5.effortLevel` at `high`, my choice
  (2026-12-01), since Opus 5.5 defaults to `medium`. It is keyed to that model,
  so a newer Opus behind the `opus` alias starts at its own default until I
  pick again. Every other model runs at its own default, which keeps sessions
  cheaper and faster, and the final review asks for `high` itself. Any other
  `modelSettings` entry or top-level `effortLevel` or `autoCompactWindow` that
  appears is a
  `/effort`, `/model`, or `/autocompact` write-back; discard it unless I say
  to keep that level. A stray top-level `effortLevel` does more harm here than elsewhere:
  inside this checkout this file is also project settings, and a project-level
  `effortLevel` overrides every model's own default. This covers saved
  settings only: `hq` picks a worker's effort per launch with `--effort`,
  which lasts one session and writes nothing back, and passes no
  `--autocompact`, since Claude Code's `auto` setting already compacts near
  400K on 1M models (2.1.334, 2026-12-01). Its worker list picks by role (the
  cheapest, the small one, the daily driver, the top model) with today's
  Claude model beside each, so another vendor's model can take a role when I
  name it. The pairings follow Artificial Analysis's score and cost per task
  (2026-11-09), where Fable at `medium` cost about what Opus at `high` did
  and scored higher, and Anthropic's effort docs (2026-11-15): Haiku runs at
  `high`, not the `xhigh` those numbers favored, because Anthropic's notes
  say Haiku at `xhigh` can end a turn with no visible text, which reaches
  `hq` as an empty close, and Sonnet at `medium`, the documented start for
  well-specified work. Recheck them when a model in a role changes.
  `promptCacheTtl` is `1h` (2026-10-04) because API and Vertex billing default
  the main conversation's cache to 5 minutes, and a pause past that, like an
  hq worker waiting on me, re-caches the whole conversation. A subscription
  already gets the hour, so the key only matters for paid usage there.

- **Rejected, don't propose again.** Loading the herdr rules only inside the
  Herdr desktop app through a hook: hooks are Claude Code-only, so OpenCode 2
  would lose them. They now live in `.claude/references/herdr.md`, which an
  always-loaded line tells the agent to read on its first turn in the desktop
  app, and that works in every harness.
  The one `SessionStart` hook that stays only says the session is in the desktop
  app, because no harness shows `HC_TERMINAL_ID` in context; a live trial showed
  the first-turn rule never fired without it, and the other harnesses check the
  variable with a command instead. An OpenCode 2 plugin that adds the same note
  (2026-09-27): too much machinery for one first-turn read, and OpenCode on Grok 4.6
  skipping the check is accepted. Moving the whole coding workflow into an
  on-demand skill (2026-09-27): coding is most sessions, so they'd save nothing,
  and the always-loaded file is the only text every harness re-injects after
  compaction, while Claude Code keeps 5K tokens of a loaded skill and the others
  drop it. Moving the handoff and mechanical-loop rules into a reference file:
  it saved about 1.4KB, and its trigger fires late in a long session, which is
  when rules are followed worst. Generating `.claude/CLAUDE.web.md` from a
  shared block: it would squeeze the most-tuned rules into about 3KB for a chat
  file that rarely changes. A `gh`-based scoreboard script: the audit's PR retro
  asks the same question in words, and a script here goes stale. A plan-time
  check of open branches for file overlap: one branch and worktree per ticket,
  phases stacked on top, so overlap is rare and resolved at merge by hand. The
  `tc/` branch prefix stays dropped. It was a sidebar grouping trick; the global
  Git section uses the ticket id in the tracker's own case, or
  `<github-login>/kebab-phrase` with no ticket. A rule naming a model's
  early-stop habits, like the list in Anthropic's prompting guides (a summary
  that announces the next step, an offer to continue, and the rest), globally or
  under `ship it`, and any rule setting how often to post progress updates: how
  often a model reports and where it ends a turn is left to each model's
  default. A watcher like herd-orchestrator-cli on top of `hq`: HQ already
  collects the decisions that need me, so revisit it only if HQ misses them. Two
  `review` lens lines from the 2026-09-23 audit: a new-dependency check (the
  package is the intended one, not a hallucinated or typosquatted name) and
  prompt injection into a model that can call tools. Neither mistake has
  happened, and none of my repos gives a model tools. Revisit the first if an
  agent ever adds a wrong package, the second once an app calls a model with
  tools. From the 2026-09-27 hq review: renaming `hq`, which stays. Making the
  fresh-context final review a judgment call like the other steps: it stays
  fixed, since on a small diff it is one read and it is the step most likely
  to catch something. A plain "go" opening the draft PR in a repo that is new
  to me or belongs to someone outside: there it commits on a branch and
  offers the PR, and `ship it` opens it. Where I work regularly the draft
  opens on its own, which I changed on 2026-11-15, since I act freely on
  familiar ground and want a brief check anywhere else. From
  the 2026-09-27 audit: cutting the global file's second good/bad example
  pair, since the two show different shapes, a close and a why answer; and
  `maxProseWidth`, a matter of taste that settings leave at the default.
  From the 2026-10-04 audit: dropping the UI lines on contrast and tap
  targets and on showing success only after it succeeds, the
  half-finished-work flag line, and expand, migrate, contract, for lack of a
  recorded mistake. Each guards a mistake that costs a lot when it happens,
  so they stay. From the 2026-10-31 audit: setting `notes = false` in
  herdr-core's config so `hq` could type slash commands and approvals into
  desktop workers. It is machine-wide and strips the tag that marks every
  `hc` message as another agent's, so approvals stay with me. Slash commands
  no longer do (2026-11-09): `hq` types them with `hc keys`, which needs no
  setting.

- **Where the global file differs from Anthropic's prompting advice, it does so on purpose.**
  Anthropic leans toward prose with little bold, calm emphasis, and saying what
  to do rather than what not to do. The file keeps bold-led lists for three or
  more parallel items that each need a sentence, because I skim down the left
  edge, keeps its one `IMPORTANT` for the reason in the response-style gotcha
  above, and keeps its "don't" lines next to the "looks like this / not like
  this" examples that show the positive shape. An audit that finds these is
  looking at a decision, not drift.

- **The Claude Code sandbox stays off.** It doesn't run on native Windows, where
  I use this setup. On macOS or Linux it would be real OS-level containment
  that auto mode's classifier doesn't replace, so turn it back on if one of
  those becomes a daily machine.

- **Two lines in `.claude/CLAUDE.md` look like duplicates and are not.**
  The Communication hatch ("Break any of these rules...") is not a copy of
  the preamble: the preamble asks for a why, and for a wording deviation that
  why is the meta commentary the start-with-the-substance line bans.
  And the subagents line stays even though Claude Code's Agent tool says not
  to spawn unless asked; that note is about cost on the plan, and the file
  overrides harness defaults.
