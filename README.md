# dotfiles

Personal config for git, Bun, VS Code and Cursor, Ghostty, the Herdr desktop app,
Claude Code, and OpenCode 2. The installer symlinks files from this repo into
their real locations, so edits update the linked files immediately. Active
sessions may need a reload or restart to use revised instructions.

**[My stack](docs/stack.md)** is the page to open on a new computer: every tool I
use, what it's for, and what to set up by hand.

## Install

```bash
git clone https://github.com/tommyxchow/dotfiles.git ~/Developer/dotfiles
cd ~/Developer/dotfiles
./install.sh
```

Same command everywhere. On Windows run it from Git Bash with **Developer
Mode** on (Settings > System > For developers); the installer stops with that
hint when it cannot create symlinks.

It installs no programs. For each command-line tool the repo calls that isn't
on PATH, it prints what breaks and the winget or Homebrew line to run: a
`WARN` for a needed tool like `jq`, a `NOTE` for an optional one like
`ffmpeg`. The list, one line per tool, is
`machine-tools.sh`. On a work copy it leaves out what `outside-tools.txt` marks
personal only.

On a fresh machine you can also clone, open this repo in Claude Code or
OpenCode 2, and say **resync**, which follows `docs/resync.md`.

The installer is idempotent. An existing real file at a target gets moved to `.bak`
first, and the backup is deleted again if it turns out to be byte-identical to the repo
copy. A `.bak` already there is kept under the day's date, like
`cli.json.2026-12-21.bak`. `*.bak` is gitignored. Links from older layouts are swept on every run: in
the folders the installer manages, a link that points into this repo but was
not made on this run is removed, and so is a dangling link left by a deleted
dotfiles checkout.

On a Windows PC with WSL, `./linux.sh` makes a Linux with everything the
sessions need and runs the installer in it, in about five minutes. Run it again
to bring that one up to date. It uses Ubuntu's own image, keeps the Windows
drives and programs out of reach in there, and signs in to nothing: it ends by
naming the two sign-ins that are left to you. `./linux.sh trial` makes one under
another name, and `wsl --unregister trial` deletes it with all that's in it.
(Test: `bash linux.test.sh`.)

Two installs at once take turns. The second waits up to ten minutes for the
first, then stops without changing anything (`install-turn.pl`; test:
`bash install-turn.test.sh`).

## What gets linked

| Repo path | Target |
|-----------|--------|
| `git/.gitconfig` | `~/.gitconfig` |
| `git/ignore` | `~/.config/git/ignore` |
| `bun/.bunfig.toml` | `~/.bunfig.toml` (Bun and `bunx` wait three days before taking a new release, and `bun add -g` puts a tool's command in `~/.local/bin`; npm, and pnpm where it's installed, get the same wait as a line in their own settings) |
| `vscode/settings.json` | VS Code user settings, and Cursor's where Cursor is set up |
| `vscode/keybindings.json` | VS Code user keybindings, and Cursor's where Cursor is set up |
| `ghostty/config` | `~/.config/ghostty/config` |
| `chrome-devtools/config.json` | `%LOCALAPPDATA%\Google\cd4a\config.json` on Windows, `~/.config/cd4a/config.json` elsewhere (every copy of Google's `chrome-devtools-mcp`: no usage statistics, no page addresses sent off for speed data, and sensitive request headers hidden) |
| `fonts/*/*.otf`, `fonts/*/*.ttf` | copied into this user's font folder by `install-fonts.sh`: `~/Library/Fonts` on macOS, `%LOCALAPPDATA%\Microsoft\Windows\Fonts` on Windows, under a name for each version, since Windows keeps a loaded font's file open, and registered under the current user so Windows loads it at sign-in, and `~/.local/share/fonts/dotfiles` on Linux, followed by `fc-cache`. These include Figtree, Allo TT for Herdr, Departure Mono for what its animals say, the serifs listed below for Docs, and Nordwand Mono for VS Code, Cursor and Ghostty with its classic `l`, `m`, `r` and `f` (stylistic set `ss01`). Symbols Nerd Font is the icon fallback VS Code and Cursor list after it, so prompt and file icons draw in their terminal; Ghostty has those icons built in. Test: `bash install-fonts.test.sh` |
| `.claude/settings.json` | `~/.claude/settings.json` |
| `install-claude-config.sh` | sets `leftArrowOpensAgents` to `false` in `~/.claude.json`, the one file Claude Code reads that key from, so Left at an empty prompt does nothing instead of backgrounding the session into the agents view (`claude agents` still opens it); written only when it differs, and never creates the file on your own computer. In a Claude Code cloud session it makes the file and adds Parallel's web search there too. Test: `bash install-claude-config.test.sh` |
| `outside-tools.txt` | nothing linked: every outside tool, what it sends to whom, and which are personal only. `install-outside-tools.sh` keeps those from being suggested on a work copy, and `bin/work-tools.mjs` checks what a sync brings there (test: `node --test bin/work-tools.test.mjs`). `docs/upstream.md` has the steps |
| `.claude/CLAUDE.md` | `~/.claude/CLAUDE.md` |
| `.claude/CLAUDE.md` | `~/.config/opencode/AGENTS.md` (OpenCode 2 user-global instructions) |
| `.claude/references/` | `~/.claude/references` (situational rules the global file tells agents to read) |
| `CLAUDE.md` | `AGENTS.md` in this repo (OpenCode 2 project instructions; installer-only) |
| `plugins/tc/skills/*` | `~/.claude/skills/<name>` (OpenCode 2 reads this path too) |
| `plugins/doc-links` | `~/.claude/skills/doc-links` (a Claude Code mod: a link to a file opens in Herdr on a click) |
| `.claude/hooks/*.sh`, `*.jq` | `~/.claude/hooks/<name>` (Claude Code hook scripts and the jq programs they read; the hooks table below says what each one does) |
| `git/hooks/pre-commit` | this repo's git hooks folder (warns of a commit that grows `.claude/CLAUDE.md` past the installer's `GLOBAL_FILE_BUDGET`; `git/hooks/hook-target.sh` picks the folder, and skips one outside this repo; test: `bash git/hooks/pre-commit.test.sh`) |
| `git/hooks/pre-push` | the same hooks folder (on a push to this public repo, runs `leak-check` over the pushed commits' authors, messages, file paths, and added lines and stops the push on a hit; other remotes pass that check; to any remote, stops one that would delete `main` or the default branch; test: `bash git/hooks/pre-push.test.sh`) |
| `.claude/agents/*.md` | `~/.claude/agents/<name>.md` (Claude Code agent definitions; `reviewer-quick` and `reviewer-deep` are the fresh-context final review, `lookup` the cheap read-only helper, `critic` the fresh look at a finished screen) |
| `opencode/cli.json` | `~/.config/opencode/cli.json` |
| `opencode/themes/flexoki-neutral.json` | `~/.config/opencode/themes/flexoki-neutral.json` (the theme `cli.json` picks: Herdr's Flexoki surfaces with Flexoki's own hue scales, so OpenCode 2 matches the Herdr window in light and dark) |
| `codex/hooks.json` | `~/.codex/hooks.json` (only where Codex has its folder; Codex asks you to trust it once, and again when it changes) |
| `opencode/tc-context` | `~/.config/opencode/tc-context` (OpenCode's full window and shared turn handling) |
| `opencode/tc-mini/server.js` | `~/.config/opencode/plugins/tc-mini.js` (server events for Mini in Herdr) |
| `bin/wait-for` | `~/.local/bin/wait-for` (agents wait on a URL with a deadline, or with `--job` on something they started; the installer warns when that folder is not on PATH) |
| `bin/push-watch` | `~/.local/bin/push-watch` (`push-watch --expect <full-commit-hash> [branch]` refuses a different `HEAD` before contacting origin. Save the hash before changing checkouts. Without `--expect` it pushes the current `HEAD`. The branch defaults to the current one. It waits for that commit's GitHub Actions runs and any check another app posts on it, like a deploy, prints each result, and ends on one verdict line, `GREEN`, `RED`, `NO CI`, `NOT PUSHED`, or `NO RESULT`; run again to pick the watch back up; tests: `bin/push-watch*.test.sh`) |
| `bin/token-spend.mjs` | `~/.local/bin/token-spend` (`token-spend` for today or `token-spend 7` for a week: Claude tokens and list prices by day, model and session, or just the total with `--json`. `token-spend analytics` supplies Herdr's Analytics page. `token-spend jobs since 2026-12-28` appends Claude worker results. A later `correction` replaces the same session when read. `pending: true` means still working. `token-spend trial 7` reads setup usage and [jobs matched by hand](docs/models.md#1-our-own-numbers-first). Use `--jobs` for just the comparison or `--text` for a summary. Tests: `bin/token-spend.test.mjs`, `bin/model-jobs.test.mjs`, `bin/agent-counts.test.mjs`.) |
| `bin/leak-check.mjs` | `~/.local/bin/leak-check` (`leak-check <file>`, stdin, `leak-check commits <range>`, or `leak-check copy <note>`, which puts a note on the clipboard only when it is clean: flags text that could identify an employer, like a private Git host, an unlisted URL host, a ticket id, an email, a chat channel, a secret, or a name from the denylist at `~/.config/leak-check/denylist.txt`, which stays outside every repo; `docs/upstream.md` runs it on both sides of the loop; test: `node --test bin/leak-check.test.mjs`) |
| `bin/docs-history.mjs` | `~/.local/bin/docs-history` (keeps older versions of the docs in `~/docs`, in a git history on this computer, at `~/.local/state/docs-history`: the installer runs `docs-history init`, which sets it up once and saves, and each turn's end saves what changed; videos, `node_modules`, a phone's copies in `phone/`, and files over 10 MB are left out, and once a day a picture that was replaced or deleted over a month ago is dropped, which `docs-history trim --dry-run` lists first; once a day, while nobody is at the computer, it packs the PNGs in `~/docs` tighter with `bin/docs-pictures.mjs`, with every pixel and name as it was; read one with `git -C ~/docs log` and `show`; tests: `node --test bin/docs-history.test.mjs bin/docs-pictures.test.mjs`) |
| `bin/docs-backup.mjs` | `~/.local/bin/docs-backup` (sends a copy of `~/docs`, of Claude Code's memory notes, and of the activity log and HQ's notes to one private GitHub repo once a day, from a git folder of its own; off until `docs-backup on <owner/repo>` is run on a computer, and only for that computer; `docs-backup off` stops it, `preview` names what would go and what stays, `send` sends now, and `status` says when it last saved and what stays off GitHub; what `~/.local/state/docs-backup/left-out` names isn't sent, nor what has a word from `work-words` beside it in it, and neither is a file that seems to hold a secret, until `docs-backup allow <file>` says it doesn't; a PNG goes only when a doc, the log or HQ's notes name it; the days sent before keep what stays now, and `status` names it, until you run `docs-backup start-over <docs, memory or state>`, which drops every older day of that part for good; the top of the script has the commands that restore them; test: `node --test bin/docs-backup*.test.mjs`) |
| `bin/activity.mjs` | `~/.local/bin/activity` (the activity log: `activity` lists today, `activity 2026-12-19` another day, `activity find <words>` searches every day, your requests and answers and the docs at once, and `activity add shipped "<one sentence>" --more "<the story>" --link <url or file>` adds an entry, with `decided`, `wrong`, and `read` as the other kinds; `activity ask "<what you asked for>" --said "<your words>"` keeps a list of your asks with where each stands, which Home shows, and one that needs you can carry `--copy`, `--link` and a `--step` for each thing to do; `activity today` fills in the doc called Today, `~/docs/today/plan.md`, and `activity today -` adds your words to it, by `bin/today.mjs`; `activity recap week`, or a month or two dates, tells those days as text to paste or, with `--open`, as a page in Docs, by `bin/range.mjs`; the sidebar's Activity and the Activity page in Docs show it, and Pipeline adds merged pull requests and plain pushes through it; a file a day in `~/.local/state/activity`, kept 90 days, on this computer only unless `docs-backup` is on; the format and the kinds are in `herdr-app/shared/activity.js`; tests: `node --test bin/activity*.test.mjs bin/today.test.mjs`) |
| `bin/phone-doc.mjs` | `~/.local/bin/phone-doc` (`phone-doc <doc.md>` makes a PDF of a doc that reads well on a phone, pictures and questions included, at `~/docs/phone/<title>.pdf`, for a session to send there; needs Chrome or Edge; test: `node --test bin/phone-doc.test.mjs`) |
| `bin/phone-picks.mjs` | `~/.local/bin/phone-picks` (`phone-picks <doc.md>` makes the questions in a picks doc into one page to tap through on a phone, in the fonts and themes picked in Herdr, at `~/docs/phone/picks.html` with the full-size pictures it opens in `picks-pictures` beside it, tries it at phone size, and prints the link for the chat; Done on the page saves the picks for the session to read once “done” is typed in the chat; the page is `bin/phone-picks.html`, one private page is used for every round, and its address is in `~/.local/state/hq/picks-page`; needs Chrome or Edge; test: `node --test bin/phone-picks*.test.mjs`) |
| `bin/slow-steps.mjs` | `~/.local/bin/slow-steps` (`slow-steps` lists what got slower than usual today, like CI, the installer, the tests, hooks, finished work waiting to go live, or sessions that sit waiting, which `bin/waits.mjs` counts from their transcripts, and `slow-steps week` how long each took beside the week before; HQ hears it from its wait, and a session without HQ from the tool that ran; its limits are one table at the top of the file, and the times are in `~/.local/state/slow-steps`; test: `node --test bin/slow-steps.test.mjs`) |
| `bin/disk-care.mjs` | `~/.local/bin/disk-care` (`disk-care` says what this setup's own files take, by kind, how that changed in a week and what's past its size; `disk-care count` counts now. The docs' daily run counts once a day while nobody is at the computer, HQ hears of a kind past its size, and its list of limits is what ends the logs and leftovers nothing else ends. The same run deletes for good the pictures, films, fonts, compiled files and command output that Claude's sessions left in Temp and nobody touched for 14 days, by the rules at the top of `bin/old-scratch.mjs`: `disk-care scratch` says what would go, and `~/.local/state/disk-care/deleted.log` what went; tests: `node --test bin/disk-care.test.mjs bin/old-scratch.test.mjs`) |
| `bin/release-check.mjs` | `~/.local/bin/release-check` (`release-check vite@8.4.6` looks at an npm release before it skips the three-day wait, and at what it brings that's as new: advisories and malware reports, who published it, install scripts, new dependencies, and its tag on GitHub; it installs nothing; tests: `node --test bin/release-check.test.mjs`) |
| `bin/cloud-sessions.mjs` | `~/.local/bin/cloud-sessions` (`cloud-sessions list` prints the sessions that run in the cloud, Claude's as an open session here last saw them, with each one's last push. What the cloud is on a computer is in `~/.config/cloud-sessions.json`, off with no file, as [`docs/cloud.md`](docs/cloud.md) says; tests: `node --test bin/cloud-sessions.test.mjs`) |
| `bin/claude2`, `bin/claude2.ps1` | `~/.local/bin/claude2` (Claude Code on a second account, signed in at `~/.claude2`, and only where that folder exists; `claude` stays on the main one) |
| `install-accounts.sh` | links the rest of `~/.claude2` to the main account's, where that folder exists, so either account can carry on what the other began ([`docs/accounts.md`](docs/accounts.md); test: `bash install-accounts.test.sh`) |
| `bin/node-command.ps1`, `bin/wait-for.ps1`, `bin/push-watch.cmd` | Windows only, beside each command above, like `~/.local/bin/token-spend.ps1` (PowerShell can't run a script with no extension, and opens a "Pick an app" box instead; test: `bash install.test.sh`) |
| `herdr-app/mods/*` | copied into `~/.config/herdr-app/mods/<name>`, with `herdr-app/badge.mjs` linked into `tc-side` (the Herdr desktop app's sidebar) |
| `herdr-app/shared/own-keys.js` | the shortcuts that close or rename a tab, a pane or a space, which `set-keys.mjs` also gives a second line in `keys.json` for the `tc` layout, so they ask in our own box |
| `herdr-app/shared/*` | bundled into each mod that imports it, or copied into its `shared/` folder for scripts Node runs or when Bun can't bundle it: the session picker, menus, title rules and the rest the mods share |
| `herdr-app/custom.mjs` | run by the installer when a copy of this repo has a `herdr-app/custom.js`, its own changes to the panels (`herdr-app/guide/customizing.md`); test: `node --test herdr-app/custom.test.mjs` |
| `herdr-app/make-layout.mjs` | run by the installer to write `~/.config/herdr-app/layouts/tc.json`: Herdr's own `main` layout with these mods in its places. Settings > Look controls the interface and terminal fonts. `install-mods.sh` starts them at Allo TT and JetBrains Mono on a new computer and keeps existing choices and resets. |
| `herdr-app/set-keys.mjs` | run by the installer to point the shortcut for Herdr's command list in `~/.config/herdr-app/keys.json` at our own search, `tc-search`, and give the ones that close or rename something their line for the `tc` layout, and take out the one for the next layout, leaving every other key alone |
| `fonts/allo-tt/*.ttf`, `fonts/departure-mono/*.ttf` and the folders in `herdr-app/shared/serifs.js` | also copied into `~/.config/herdr-app/fonts` before the panels reload. Herdr loads them itself even where the per-user install failed. Reading default starts at Literata. The three dots over a doc let you pick Sans, Literata, Merriweather or Roboto Serif for all readers until you change the default in Settings. |
| `herdr-app/themes/*` | copied into `~/.config/herdr-app/themes` (Tidy dark and light, which the layout wears, made from Flexoki as the Credits note says) |
| `herdr-app/bearded.mjs` | makes Monokai Black and OLED from the VS Code extension or GitHub. Search for `theme:` in Herdr to pick one or Tidy Dark in dark mode, or Tidy Light in light mode |
| `herdr-app/check-themes.mjs` | run by the installer after the theme copy: warns when a theme is missing a panel color the installed Herdr lists in `herdr.d.ts`, or sets one it no longer lists |
| `herdr-app/win.mjs` | not installed: run from a checkout to drive a private Herdr window, a step at a time (`do`, `click`, `theme`, `size`, `shot`, `close`), as `herdr-app/guide/trying.md` says; `herdr-app/windows.mjs` lends out two windows and a third for a check that says why it needs its own, and says who has them, `in-linux.mjs` with `in-linux-inside.sh` opens three more in the test Linux of a Windows PC, `fresh-home.mjs` empties one for the next, and `changed-panels.mjs` says which panels a change reaches; tests: `node --test herdr-app/win.test.mjs herdr-app/in-linux.test.mjs herdr-app/windows.test.mjs herdr-app/changed-panels.test.mjs` |
| `herdr-app/try.sh` | not installed: run from a checkout to try a mod in a private Herdr window (`up`, `wait`, `shot`, `down`), as `herdr-app/guide/trying.md` says; `shot` waits for the frame to settle with `herdr-app/settle.mjs`; tests: the `herdr-app/try*.test.sh` suites and `node --test herdr-app/settle.test.mjs` |
| `herdr-app/cloud.sh` | not installed: put before a command, it gives Herdr a screen on a Linux computer that has none, like a cloud session's, as `herdr-app/guide/cloud-session.md` says; `herdr-app/pointer.sh` moves the pointer there as `pointer.ps1` does on Windows; test: `bash herdr-app/cloud.test.sh` |
| `.claude/statusline-command.sh` | `~/.claude/statusline-command.sh` (design notes in `docs/statusline.md`) |

Herdr removes its matching copies of IBM Plex Serif, Source Serif 4 and the old Literata Bold and Bold Italic files. Windows unregisters its own copies and sets them aside in `~/.local/state/dotfiles/fonts`. macOS sets aside only those two Literata files there. Linux keeps all the per-user copies.

Ghostty is macOS/Linux only, so the installer skips it on Windows.

Windows Terminal settings are not linked (profiles and GUIDs are machine-local).
OpenCode 2 still has no Windows keybind section. Use the same WT `sendInput`
CSI-u pattern as [V1's Shift+Enter note](https://opencode.ai/docs/keybinds/#windows-terminal).
`unbound` is not enough. OpenCode 2 does not publish these strings; they use
that same encoding (`ESC[13;2u` for Shift+Enter). Leave Ctrl+Shift+Tab
on WT. Store path:
`%LOCALAPPDATA%\Packages\Microsoft.WindowsTerminal_8wekyb3d8bbwe\LocalState\settings.json`.

| Chord | Sequence | Why |
| --- | --- | --- |
| Ctrl+Tab | `ESC[9;5u` | WT next-tab; Tab has no Ctrl byte |
| Ctrl+Backspace | `ESC[127;5u` | WT sends plain Backspace |
| Ctrl+Shift+Z | `ESC[122;6u` | same `0x1a` as Ctrl+Z |
| Ctrl+M | `ESC[109;5u` | same Enter as ASCII CR; Move session / new worktree |
| Ctrl+Shift+T | `ESC[116;6u` | WT new tab; reopen session tab |

## What does not get linked

`.claude-plugin/marketplace.json` is catalog-only. `plugins/tc/` is the source
for the skill links above and for `tc@chow` on machines that only install the
plugin. Nothing else reads the marketplace file locally.

`hex/setup.json` holds my [Hex](https://github.com/anomalyco/hex) dictation settings and
general tool words. `node hex/setup.mjs`, run once with Hex open on a computer I chose to have it on,
applies them; the installer never does, so nothing changed in Hex's own window is
undone. It turns on launch at login, changes other settings only at their defaults,
and only ever adds words. Test:
`node --test hex/setup.test.mjs`.

`.claude/CLAUDE.web.md` is the web-chat version of the global instructions for
claude.ai and grok.com. The installer checks it but doesn't link it; paste it by hand. How
to keep it in step is in `CLAUDE.md`.

## Instructions

`.claude/CLAUDE.md` is the one global instruction file; how each harness
picks it up is under Harnesses below. Rules that only matter in one situation
live in `.claude/references/` (working inside the Herdr desktop app, writing tests, building a screen, and
editing instruction files), and the global file names each one with the moment
to read it, so every session doesn't carry them. Anything
specific to this repo belongs in the root `CLAUDE.md`, which says when to read
the longer notes: `docs/decisions.md` for why the settings, hooks, skills,
plugins, and themes are the way they are, and `docs/herdr-ui.md` for changing
Herdr's panels, whose guide is in `herdr-app/guide`. `.claude/settings.json`
holds Claude Code permissions, model, theme, plugins, statusline, and
marketplaces.

## Skills

First-party skills are the directories under `plugins/tc/skills`, live links
into `~/.claude/skills` that Claude Code and OpenCode 2 both read. Slash any
of them from any repo after the installer has run; OpenCode 2 reaches them
through its `/skills` picker instead. Details live in the skill files.

| Slash | When |
|-------|------|
| `/vet` | A claim, version, known issue, or "is this still true". Not "is this code correct". Reports, then waits. `quick` is a few claims, a page each. |
| `/video` | A video from a link or file: its words from the captions, one sheet of pictures from the whole clip, then closer frames where it matters. A session picks it up by itself when you share one. |
| `/tdd` | Build new behavior test first: name the cases, red, then the smallest code that passes. |
| `/polish` | Shape of code you already wrote. `quick` is inline and removal-only. `project` asks which big pieces of a whole codebase could go, and picks up easy speed. |
| `/review` | Real bugs, security, performance, edge cases, and missing pieces in pending changes. Reports; fixes only when told. `quick` is about two minutes on a small change; `deep` is for what can't be undone, and reproduces its findings. |
| `/pass` | Slice is done: apply this session's confirmed review findings, vet, leftovers, polish if code-shaped, ready to commit, then the commit. `quick` trims vet and polish. |
| **finalize** | The final step, said on demand: the full review in a fresh context, then `pass` applies what it confirmed and commits. With a PR open, it goes through `pr check` when your local head matches the PR and nothing is pending, and otherwise reviews against the PR's base. "review/pass" in either order means the same. |
| `/pr` | Bundle small related work into one PR, and split only what has a reason to be apart, while it's planned. Then prepare the task, review its complete final diff, publish a draft with acceptance evidence, then watch its CI to green. Again later to address feedback and update the body. `pr check` reports readiness; `pr ready` checks and flips the draft; an explicit `pr rebase` restacks. Never merges. |
| `/uat` | Check a finished change in a real browser or on a device, fix what it finds, and record the evidence. Runs when you say `uat` or `qa`, or a change needs a device; a session's own drive with the UI checks and critic counts as the browser check without it. |
| `/refresh` | Occasional package/framework catch-up in a **product** repo. |
| `/grill-me` | Stress-test a plan through the harness's question tool. Ends in the acceptance checklist `tdd` and `pr` work from. |
| `/hq` | Manual only. Run this Herdr desktop app session as a coordinator: dispatch tasks to workers in their own worktrees, wait on them, relay their questions, report status. Picks each worker's model and effort at launch, runs Claude models in Claude Code, picks up sessions already running, and closes the workers it started once their job is over. When you leave, by your words or after 20 minutes with no key or mouse, it goes on autopilot by itself and gives you one recap when you're back. One HQ runs at a time. Start it with `claude --name hq --effort high`: workers' messages reach it by that name, and high helps with your tougher questions. Never builds or approves for you, and merges only a PR you name. |
| `/retro` | When you ask, or by itself from `hq` at a busy day's end: reads one day's sessions, closes, board, rule breaks, spend, and commits, and writes `Retro <date>.md` in `~/docs/retro/` with red flags, asks that never got built, repeated friction, preferences you keep stating that no file holds yet, what was overdone, and picks marked as a cut made without asking, safe to dispatch, or a question for you. It then corrects that day in Activity and writes its recap, which `/retro recap <date>` does alone. `/retro look back`, which `hq` starts after every seven retros, reads those instead and says what kept coming back, what held, and which rules can go. Proposes only; test: `node --test plugins/tc/skills/retro/day.test.mjs`. |
| `/learn` | A learning session with a log. `learn <topic>` teaches a subject from first principles, a small piece then one question, in about twenty minutes. `learn by building <thing>` makes one tiny real thing in stages that each run: you guess first and type the piece that matters, and the agent does the rest. `learn debrief` reads what agents shipped (commits, PR bodies, worker closes) and walks you through the three to five things worth knowing. `learn deep <topic>` is a long course you choose on purpose: placement, a skill map with levels, strict scoring, a final assessment, and progress in `~/learning/deep/` that a later session resumes. `learn check` asks about older entries. Takeaways go in `~/learning/log.md`, outside this repo. |
| `/cleanup` | Repo hygiene: finished and dead worktrees, merged branches, stale refs. Moves a finished worktree to a holding place for 7 days, then deletes it with its branch. Removes a branch whose PR merged at its tip, and reports both; for everything else, shows the exact list and asks what to delete. |
| `/tldr` | A skimmable summary, answer first. Bare is the last few messages; it also takes a topic, file, URL, pasted text, `changes`, `pr` with a number or URL, or `session`. `report pr` with a URL writes the one screen Changes shows of a pull request (tests: `node --test plugins/tc/skills/tldr/report.test.mjs`). |
| **resync** (this repo) | This **machine**. Follow `docs/resync.md`. |
| **audit** (this repo) | This **setup**. Follow `docs/audit.md`: re-examine the instructions and skills against current harnesses and recent pain, then propose. |
| **check the model table** (this repo) | Which **model** does which work. Follow `docs/models.md`: check our own numbers, the vendor's pages and the benchmarks, then change only the rows of `.claude/references/models.md` that should change. |
| **upstream from work** (this repo) | Ideas from a work fork. Follow `docs/upstream.md`: saying `upstream note` at work copies a reworded note to the clipboard, pasting it here adopts the clearly wanted items and asks about the rest, and `sync from personal` at work takes the result back with a short digest. `leak-check` guards both ends. |

How the skills chain during a task, including `ship it` and how each step is
sized to the change, is the "How a task runs" section of `.claude/CLAUDE.md`.
Slash commands are shortcuts into it.

The official `gh` skill and the `hc` and `herdr-app` skills sit in the same folder but come
from their own tools, not this repo. Resync installs and refreshes them, and
`docs/decisions.md` lists what must never be installed twice.

## Harnesses

### Claude Code

The installer links instructions, skills, and the statusline. Marketplace
plugins still need `claude plugin install`, since `settings.json` only declares
them (see Maintenance below). Install each, then `/reload-plugins`. Skip
`tc@chow` on a machine that ran the installer, since those skills are already
linked:

```bash
claude plugin install typescript-lsp@claude-plugins-official --scope user
claude plugin install frontend-design@claude-plugins-official --scope user
claude plugin marketplace add emilkowalski/skills
claude plugin marketplace add jakubkrehel/skills
claude plugin install emil@emilkowalski --scope user
claude plugin install interfaces@interfaces --scope user
```

`emil@emilkowalski` and `interfaces@interfaces` are enabled in `settings.json`,
so Emil's design and animation skills and Jakub Krehel's interface skills are
there in every session, for a few thousand tokens of descriptions.

Use the CLI over the interactive `/plugin` menu: the menu installs to
**project** scope, which pins the plugin to one repo while user-scope
`enabledPlugins` enables it everywhere, so it shows up as "enabled but
missing" in every other repo. Check the `/plugin`
**Errors** tab afterwards; `typescript-lsp` reports `Executable not found in
$PATH` until `typescript-language-server` is installed. Saying **resync** in
this repo does all of this.

#### Hooks

`.claude/settings.json` runs these, all ours. `docs/decisions.md` says
what a session must not change about them.

| Event | Script | What it does | Test |
|---|---|---|---|
| `PreToolUse`, Bash and PowerShell | `.claude/hooks/guards.sh` | Reads the command once and starts only the guards below whose words are in it, so an ordinary command starts none. A guard that fails partway blocks the command, and so does one that arrives cut off. | `stdin.test.mjs` |
| through `guards.sh`, Bash | `.claude/hooks/shell-parse-guard.sh` | Parses the command with `zsh -n` under Claude Code's shell options and blocks one that doesn't parse. With no zsh, as on Windows, or a Claude Code shell other than zsh, it lets everything run, so it only works on a Mac; a `bash -n` branch for Git Bash is a follow-up with no replay behind it yet. | `shell-parse-guard.test.sh` |
| through `guards.sh`, Bash | `.claude/hooks/rm-guard.sh` | Checks `rm` and `rmdir` in any mix of upper and lower case, with or without `.exe`. Blocks a delete Claude Code would stop at a permission prompt even in auto mode, like `$DIR/*`, `$DIR/{a,b}`, `$DIR/$name`, a bare `*`, or `old/*` after a `cd`, and says how to write it. It also blocks a command holding `$${` or `$$(` where Claude Code can't read it and would ask. If the parser takes more than five seconds, the command is blocked. `rm-guard.ask.mjs` tries its cases on the installed Claude Code. | `rm-guard.test.sh` |
| through `guards.sh` | `.claude/hooks/package-guard.sh` | Blocks a bare command of another package manager where the nearest lockfile is Bun's or pnpm's, names the right one, and allows `npm view`. The global package manager line keeps the rule in words for OpenCode, which runs no such hook. | `package-guard.test.sh` |
| through `guards.sh`, Bash | `.claude/hooks/pipe-guard.sh` | Blocks a test, lint, or type check piped into another command when the next step acts on its exit code, with `&&`, `\|\|`, or `$?`, and says to add `set -o pipefail`. | `pipe-guard.test.sh` |
| through `guards.sh` | `.claude/hooks/push-guard.sh` | Blocks a `git push` that publishes the default branch by name from any terminal with an ancestor labeled `tc.agent=hq` or `hq-retired` (read with `hc ls`, since `hc get` marks a worker's news seen), and says to push `<sha>:<dest>`. | `push-guard.test.sh` |
| through `guards.sh` | `.claude/hooks/window-guard.sh` | Blocks an hq worker's `herdr-app do` that would act on the user's own window, apart from the `tc-docs` commands that list, mark, or open a doc, or reply to a comment on one. `under-hq.sh` tells it and the push guard who is a worker. | `window-guard.test.sh` |
| through `guards.sh` | `.claude/hooks/merge-guard.sh` | Asks about standards and decisions outside README indexes, release or migration steps and short file lists. It asks when `jq` or `gh` is missing, and refuses an unclear target or an unreadable, failed or slow lookup. | `merge-guard.test.sh` |
| through `guards.sh` | `.claude/hooks/watch-guard.sh` | Asks the session to give GitHub watches at least a minute between requests. | `watch-guard.test.sh` |
| `PreToolUse`, Edit and Write | `plugins/tc/skills/hq/screen-read.mjs` | Checks that the session editing a screen, or a page made to be a picture, has read the screen guide or its small-fix instructions and has loaded one craft skill, which it names. An edit of only words needs no skill. | `screen-read.test.mjs` |
| `SessionStart` | inline | Lets Mac zsh pass an unmatched glob on. Skips sessions with the PowerShell tool, which needs a file of plain assignments. | `zsh-start.test.sh` |
| `Stop` | `plugins/tc/skills/hq/turn-check.mjs` | Checks HQ’s claims and board links. `node plugins/tc/skills/hq/replay-checks.mjs` reports counts for the past week locally, including possible missed questions. The question reminder is off. | `turn-check.test.mjs` |
| `SessionStart` | inline | Prints one line saying the session is in the Herdr desktop app when `HC_TERMINAL_ID` is set, which is how the global first-turn rule fires. | |
| `SessionStart` | `plugins/tc/skills/hq/session-start.sh notice` | Acts only in the terminal labeled `hq`: tells HQ to Read its core after a compaction or resume. It is the fast entry, so a slow `--apply` can't time it out. | `hooks.test.sh` |
| `SessionStart` | `plugins/tc/skills/hq/session-start.sh` | Also only in `hq`: runs `finished-workers.sh --apply` to end finished workers, unless the session isn't the one HQ recorded in its state folder, and warns about HQ's waits, unread closes, and board. | `finished-workers*.test.sh` |
| `Stop` | `plugins/tc/skills/hq/save-close.sh` | Saves each named desktop agent's last message for `hq`. One HQ hasn't read yet is never replaced: the next goes below it. A note from a worker that still waits on its own background work is marked as one until its full close comes, and what HQ has read is copied to `closes-archive/` before the next. | `save-close.test.sh`, `save-close-writes.test.sh` |
| `Stop` | `plugins/tc/skills/hq/wait-guard.sh` | Tells HQ, and only HQ, to start its `hc wait --children` when a worker is working with none running, and names any unread close. It says nothing while every worker is idle, since the agents list shows a session holding a background command as waiting, and an idle HQ should read idle (2026-12-07). | `hooks.test.sh` |
| `UserPromptSubmit` | `.claude/hooks/activity-said.sh` | Writes an answer typed in chat, like `20c 21a`, into the activity log when it matches a question open in a doc or on HQ's board. It runs with `async`, so no message waits for it. | `activity-said.test.sh`, `herdr-app/shared/chat-answers.test.mjs`, `bin/activity*.test.mjs` |
| `UserPromptSubmit` | `.claude/hooks/lasting-wish.sh` | Only for HQ: when a typed message sounds like a wish meant to last, like "in general we should", adds one line asking HQ to name the rule it changes or say it's only for now. It isn't `async`, since an async hook's words reach Claude a turn late, and it takes about 40ms, or 100ms when it speaks up. | `lasting-wish.test.sh` |
| `Stop`, `StopFailure` | `.claude/hooks/activity-close.sh` | Writes a finished task's closing message, one with a `Checks:` line, into the activity log, and a usage limit that stopped a turn. It runs with `async`, so no turn waits for it. | `activity-close.test.sh`, `bin/activity*.test.mjs` |
| `StopFailure` | `plugins/tc/skills/hq/save-close.sh` | A turn that ends on an API error, like a usage limit, runs this instead of `Stop`. It saves a one-line notice as the agent's unread close, like `Turn stopped on rate_limit, with no close: <error text>`, and keeps a close HQ hadn't read below it. `finished-workers.sh` marks a worker whose close is such a notice as `check`, so it isn't ended mid-task. | `save-close.test.sh`, `finished-workers-closes-running.test.sh` |
| `Interrupt` | `plugins/tc/skills/hq/save-close.sh` | The same notice for a turn an interrupt ends, like `Turn interrupted (user, stop), with no close`. An Esc's notice says it isn't a crash, since HQ presses Esc to redirect a worker, and a permission denial's says the worker may be blocked. A rewind writes nothing. | `save-close.test.sh` |
| `Stop`, `StopFailure`, `Interrupt` | `bin/docs-history.mjs hook` | Saves the docs in `~/docs` that changed into their history, naming the session that wrote them, or else the one whose turn ended. It runs in the background on `Stop` and `StopFailure`, so a turn never waits for it, and it prints nothing and always exits 0. Once a day it also starts `docs-history daily`, which waits until nobody is at the computer (`bin/when-away.mjs`) and then packs the pictures, runs `docs-backup send` where that was switched on, and trims. | `bin/docs-history.test.mjs`, `bin/when-away.test.mjs`, `bin/docs-backup*.test.mjs` |

The guards' tests sit beside them in `.claude/hooks/`, and the hq hooks' tests
in `plugins/tc/skills/hq/`. `stdin.test.mjs` feeds each guard from node to
check it blocks or asks. A guard with a long `jq` program keeps it in a
`.jq` file beside it, with the shell parsing they share in `shell-words.jq`. The desktop app needs no hook of its own, since it reads
Claude Code's status by itself. Codex runs only `codex/hooks.json`: its `Stop`
saves the docs in the background, and `docs-history check` has it go on once
when a doc that turn wrote breaks what `picture.mjs --check` looks for. What
fails at a turn's end is in `~/.local/state/docs-history/docs-history.failures`,
at most 200 lines. OpenCode 2 runs none of these; there,
`opencode/tc-context` sets the desktop app's context labels, saves a worker's
last reply for `hq`, runs `docs-history` at each turn's end and gives a finished
task's last reply to the activity log. Mini skips terminal plugins, so `tc-mini`
matches server events to local Mini terminals in Herdr. Each worker gets its
own reply. If a full window shows the same session, it handles docs and
activity. Only the full window logs typed answers.

Mini 2.7.0 reports its session id in an OSC 7501 record while busy. That
timing and its input box layout can change. If the plugin can't match a
record or a `-s` launch, it silently skips the turn. If `quit.sh` can't
confirm an empty prompt, the worker stays open.

### OpenCode 2

This setup is OpenCode 2 ([V2 docs](https://opencode.ai/v2/docs/)). The binary
is `opencode`, with `opencode2` left as a back-compat shim.
It reads user-global instructions from `~/.config/opencode/AGENTS.md` and
project `AGENTS.md` walking up from the working directory; the installer links
those to the shared `.claude/CLAUDE.md` and this repo's `CLAUDE.md`. Skills
come from `~/.claude/skills`. OpenCode 2 does not load Claude marketplace
plugins, so Emil's and Jakub's skills reach it only where that machine's own
`opencode.jsonc` lists their `skills` folders.

### Herdr

The Herdr desktop app runs terminals in herdr-core (`hc`) and sets
`HC_TERMINAL_ID`. A session-start hook says so, and `.claude/CLAUDE.md` then
tells the agent to read `.claude/references/herdr.md` on its first turn. That
file points to `herdr-docs.md` for Docs and `herdr-terminals.md` for
terminal commands. Agents start dev servers in a tab behind mine with the
port in the command, and make worktrees under `~/.herdr/worktrees/<repo>/`
themselves, copying over by hand the env files the app needs for local dev. Dependencies get
installed on first need.

The status line publishes model, effort, and context as terminal labels, and for
OpenCode 2 the Mini and full window plugins publish the same labels after
each turn. Its agent card keeps the full-window percentage and estimates
tokens left before an automatic summary from the model's input limit and
the project's buffer. A large tool result can bring the summary forward.
`hq` starts its workers as its own children with no tab of their
own, so each shows once, nested under it in the agents list. Clicking one opens
it over the current tab, one wait covers all of them, and the screen stays on hq.

The mods in `herdr-app/` add git info to the sidebar from
`herdr-app/badge.mjs`: the branch's pull request with its CI, like
`#12 draft ◌` while checks run, `✓` once they pass, `⊘` when one was cancelled, or `✗` when one failed;
`CI ✓` and the like on the default branch, which has no pull request; and the
uncommitted lines added and removed, like `+12 −3`, with new files counted as
added. The pull request comes from `gh`, so without `gh` signed in only the
line counts show. When it refreshes and how to debug it are in
`docs/resync.md`.

## Plugins

Personal plugins ship from the `chow` marketplace in this same repo. It and
Emil Kowalski's `emilkowalski` and Jakub Krehel's `interfaces` marketplaces are
declared in `.claude/settings.json` under `extraKnownMarketplaces`. Official plugins come
from `claude-plugins-official`, which needs no declaration.

| Path | Purpose |
|------|---------|
| `.claude-plugin/marketplace.json` | Marketplace catalog (`chow`) |
| `plugins/tc/` | Personal agent skills for planning, building, reviewing, and shipping |

### `chow` (this repo)

| Plugin | Source | Skills |
|--------|--------|--------|
| `tc@chow` | `./plugins/tc` | The same skill directories. Marketplace packaging for machines that never ran the installer. Not installed on claude.ai, where its snapshot goes stale. |

The plugin name is owner initials (`tc`) because the name prefixes every
skill at the call site.

### `emilkowalski` ([emilkowalski/skills](https://github.com/emilkowalski/skills))

| Plugin | Skills |
|--------|--------|
| `emil@emilkowalski` | Emil's design and animation skills, called as `/emil:emil-design-eng` and so on. Packaged by Emil, nothing vendored here. Don't also install them through `skills.sh` / `npx skills`, which would load a second copy. |

### `interfaces` ([jakubkrehel/skills](https://github.com/jakubkrehel/skills))

| Plugin | Skills |
|--------|--------|
| `interfaces@interfaces` | Jakub Krehel's interface skills for layout, color, typography, accessibility, and review, called as `/interfaces:better-layout` and so on. Packaged by Jakub, nothing vendored here. `afk`, `upskill`, and six others start only when typed. Read at `f8457b0` (v1.26.1) on 2026-12-15 before it was enabled. |

### Official marketplace (`claude-plugins-official`)

| Plugin | Notes |
|--------|-------|
| `typescript-lsp` | Type errors after each edit and symbol lookups for TS/JS. Needs `typescript-language-server` on PATH plus TypeScript 6 or earlier installed in the project; without a project copy the server won't start. TS 7 ships no `tsserver.js`, so a TS 7 repo gets nothing until [claude-plugins-official#4492](https://github.com/anthropics/claude-plugins-official/issues/4492) lands. |
| `frontend-design` | Distinctive frontend design guidance for new or substantially redesigned UI. |

### Maintenance

- **Installing and enabling are separate**, and so are their files:
  `enabledPlugins` here declares what should load, while install records live in
  `~/.claude/plugins/installed_plugins.json` (runtime state, not committed). A
  plugin can be enabled and not installed, or installed and not enabled.
  `claude plugin list` shows the truth.
- `/plugin marketplace update` refreshes the catalog only;
  `/plugin update <plugin>@<marketplace>` is what updates an installed plugin.
  To refresh Emil's skills: `/plugin update emil@emilkowalski`, and the same
  for `interfaces@interfaces`.
- `tc` pins no `version`, so it resolves to its source's latest commit SHA.
  Pushing is what publishes; no version bump needed. `emil` and `interfaces`
  each set one in their `plugin.json`, so an update replaces the installed copy
  only when that string changes.
- `autoUpdate: true` is set on `chow`, so `tc@chow` refreshes after a push
  (random delay up to 10 min), then Claude Code prompts for `/reload-plugins`.
  `emilkowalski` and `interfaces` set it to `false`, so their changes wait for
  resync's Outside updates check, which reads each diff first.
  First-party skills on this machine do not wait on that: they are installer
  links.

## Credits

- [emilkowalski/skills](https://github.com/emilkowalski/skills) - © Emil Kowalski, MIT. Installed as `emil@emilkowalski`; not modified in this repo.
- [jakubkrehel/skills](https://github.com/jakubkrehel/skills) - © Jakub Krehel, MIT. Installed as `interfaces@interfaces`; not modified in this repo.
- [kepano/flexoki](https://github.com/kepano/flexoki) - © Steph Ango, MIT. The Herdr themes use its palette and started from the Ghostty versions in iTerm2-Color-Schemes. `tidy-dark` and `tidy-light` differ from stock Flexoki: the reds are softer (about four fifths of the strength), the one for what needs you is its own, the light background and grays are near-neutral instead of cream, each bright color is the next shade away from the background (300 on dark, 700 on light), bright black is a readable gray, and bright white on light is the text color. Their panel colors are Flexoki's base and accent tones, the light grays de-tinted the same way, with secondary text at Flexoki's muted tone rather than its faint one and a near-black sidebar on dark.
- [BeardedBear/bearded-theme](https://github.com/BeardedBear/bearded-theme) - © BeardedBear, GPL-3.0. None of its files or colors are in this repo: `herdr-app/bearded.mjs` reads two of its themes on each machine and makes Herdr's own from them there.
- [erikdkennedy/figtree](https://github.com/erikdkennedy/figtree) - © 2022 The Figtree Project Authors, SIL Open Font License 1.1 (`fonts/figtree/OFL.txt`). `fonts/figtree` holds four unmodified TTFs from commit `032dfa7`.
- [joshpuckett/allo](https://github.com/joshpuckett/allo) - © Josh Puckett and The Inter Project Authors, SIL Open Font License 1.1 (`fonts/allo-tt/OFL.txt`). `fonts/allo-tt` holds six TTFs under the name Allo TT and three under Allo TT Tabular, converted from the v1.2.5 release by `build-allo-tt.py` beside them with the letters unchanged, since Windows draws the release's own OTFs heavy and uneven.
- [rektdeckard/departure-mono](https://github.com/rektdeckard/departure-mono) - © 2022–2024 Helena Zhang, SIL Open Font License 1.1 (`fonts/departure-mono/OFL.txt`). `fonts/departure-mono` holds the v1.500 release's one font, turned into TrueType by `build-departure-mono.py` beside it with the letters unchanged, since the release has no TTF.
- [googlefonts/literata 3.103](https://github.com/googlefonts/literata/releases/tag/3.103) - © 2017 The Literata Project Authors, SIL Open Font License 1.1 (`fonts/literata/OFL.txt`). Four text cuts and 36pt Bold for small headings are unmodified. For page titles, `TCTitleLT-Light.ttf` is the release's 36pt Light with only its names changed to give it a separate family, `TC Title LT`. This keeps Herdr from picking Bold for the title. For section headings, `TCSectionLT-Regular.ttf` is cut with fontTools from the release's variable font at weight 400 and optical size 18.75, which is 25px, as `TC Section LT`.
- [googlefonts/roboto-serif v1.008](https://github.com/googlefonts/roboto-serif/releases/tag/v1.008) - © 2013 The Roboto Serif Project Authors, SIL Open Font License 1.1 (`fonts/roboto-serif/OFL.txt`). Four 14pt text files and 20pt Bold for small headings are unmodified. For titles, 20pt Light has its own family, `TC Title RS`, and for section headings 20pt Regular has `TC Section RS`, both with the style table (STAT) omitted so Windows doesn't append the optical size to the name.
- [EbenSorkin/Merriweather4 4.008](https://github.com/EbenSorkin/Merriweather4/releases/tag/4.008) - The Merriweather Project Authors, SIL Open Font License 1.1 (`fonts/merriweather/OFL.txt`). Static cuts made with fontTools 4.63 from the upright and italic variable TTFs at width 100 and optical size 18, the smallest available. The original name is reserved. `TC Text MW` uses 400 for Regular and 700 for SemiBold in both styles because 600 barely stood out. `TC Heading MW` uses 900 for Bold. `TC Title MW` uses 300 for titles. Section headings use the text's own 400. The cuts omit the variable style table and glyph names, keeping the outlines, kerning and ligatures.
- [tywr/Nordwand-Mono](https://github.com/tywr/Nordwand-Mono) - © 2026 Tanguy Vivier, SIL Open Font License 1.1 (`fonts/nordwand-mono/OFL.txt`). `fonts/nordwand-mono` holds the Regular, Italic, Bold, and Bold Italic OTFs, unmodified, from the 2.0.0 release.
- [phosphor-icons/core](https://github.com/phosphor-icons/core) - © 2023 Phosphor Icons, MIT (`herdr-app/LICENSE-Phosphor`). The icons in Herdr's panels, in the diagrams `picture.mjs` draws and on the page `phone-picks` makes are from its 2.1.1; `herdr-app/icons.mjs` lists them.
- [ryanoasis/nerd-fonts](https://github.com/ryanoasis/nerd-fonts) - © 2014 Ryan L McIntyre, MIT (`fonts/symbols-nerd-font/LICENSE`). `fonts/symbols-nerd-font` holds `SymbolsNerdFont-Regular.ttf`, unmodified, from the v3.5.1 release. Its icons come from the sets listed with their own licenses in that folder's `README.md`.
- [DrCatHicks/learning-opportunities](https://github.com/DrCatHicks/learning-opportunities) - © Dr. Cat Hicks, CC BY 4.0, and [janestreet/agent_skills](https://github.com/janestreet/agent_skills) - © Jane Street, MIT. `learn` rewrites and combines them: the stop after one question, the first one's exercise shapes and find-it-in-the-file prompts, and the second one's placement, skill map, and strict scoring in its deep mode. The first one's `PRINCIPLES.md` is copied unchanged, with its credit, as `plugins/tc/skills/learn/references/principles.md`.
- [mattpocock/skills](https://github.com/mattpocock/skills) - © 2026 Matt Pocock, MIT. Nothing here is a copy of his files. `grill-me` is written from scratch and keeps his design-tree and frontier framing. `tdd` is also from scratch, with its seam idea and its anti-patterns adapted from that repo's `tdd`, plus the red-before-green gates from [obra/superpowers](https://github.com/obra/superpowers) and the find-the-repo's-test-command rule from [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills).
