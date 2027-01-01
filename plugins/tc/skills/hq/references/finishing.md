# Finishing a task

**Actions that need my yes run here, in your session**, since a worker can't trust a yes that another session relays:

- **Marking ready.** Have the worker run the `pr` skill's readiness check without flipping the draft, and report the PR's head commit. On my yes, confirm the head is still that commit and run `gh pr ready <pr url>`; a head that moved goes back for a fresh check.
- **Merging.** Check `node ~/.claude/skills/pr/can-merge.mjs <pr url>`. On my yes to that head, run `gh pr merge <pr url> --match-head-commit <approved SHA>`, squashing where possible. A new head needs a new check and yes. Check the board’s other PRs with `gh pr view <url> --json mergeable`. Send conflicts to their workers. Recheck `UNKNOWN` shortly.
- **A post I approved.** The worker writes the text to a file and gives you the command that sends it. Copy the file to `post-<question number>.md` beside it and link only that copy in the task's doc, which the question names. After my yes send the copy, never the worker's file, which can have changed since.

## Ending workers

At a worker's close, run `node ~/.claude/skills/uat/picture.mjs --check <doc.md>` on its doc, and send back or redraw what it lists before you tell me.

`finished-workers.sh --apply` ends every worker whose job is over, stops what it left in its own worktree (unless a live session works there), archives its close, marks its asks on Home when it can prove the work landed, and prints the reason for each. An ask it leaves at `working` or `next` is yours to mark unless it waits for a day or an answer. After no commit, the close says if it finished or handed on. Remove an ended worker's board line and name it in your message.

**End a worker in the same turn you hear the lander has joined its branch**. A later question goes to its report in Activity, its doc or a fresh session. The worktree and branch stay until the batch is on `main`.

**Whoever lands a batch marks each ask live that turn**: `activity ask <number> live "<what changed and where to look>"`. A worker's brief names the numbers. Add `--on <part>` only where I can see or try something new in Herdr. For Today and the dot, `--link` one real close-up, before beside after when available. Skip whole windows, test tables and mock-ups. After each install, check `herdr-app status` for errors before calling it live.

The other hints:

- **`keep`** waits on what its line names; end one whose question I've answered.
- **`pause`** ended a worker that only an open PR of its own kept. Nothing wakes you when that PR moves, so schedule a check of it every few hours. Mark its board line paused, with the archive path the script printed and the check's id, like `cron 3f2a`. When the wait ends, delete the check and start a fresh worker in the same checkout with that close as its brief.
- **`check`** is yours to judge. End the worker when its PR merged, I dropped the task, or its result is pushed or saved and nothing routes back to it. Ask me first when its checkout holds uncommitted work that isn't a live session's, when its board line waits on me, or when you picked it up.

To end one by hand, or when I say to close a session, which covers nothing more, even when its worktree is clean:

1. Run `quit.sh --look <t>` from this skill's folder on it and on each agent it started. When one prints `typed`, unsent words may wait in that input, or it can't be read, so stop here and tell me. Then read its close for anything it left running for someone else, like an editor or a server. Its own shell's processes die with it, so have it restart those with `hc run --bg --outlive-parent` first.
2. Stop its child terminals (their `parent` in `hc ls --json` is the worker) and, in its own worktree with no live session in it, run `orphans.sh --end <its folder> <its pid> <its address> <the terminals you stopped>` from there, with the `pid` from `hc get <t> --json`.
3. Note its address, like `t7n`, never its name, so your wait doesn't wake for its exit: `echo "<address> $(date +%s)" >>~/.local/state/hq/ended`.
4. Run `quit.sh <t> && hc rm <t>`, and only when both worked, move its close file to `closes-archive/<name>-<when>.md`. On `typed`, which means someone has typed there since, or any other failure, it may still be open: take its line back out of `ended`, stop, and tell me.

## The day's retro

The retro writes the recap and tip. At night plan what's open, deferred or promised (`board.md`). On return catch me up (`autopilot.md`). After goodnight and the last worker, check what's due. In the morning omit `tonight`:

```sh
node ~/.claude/skills/retro/day.mjs due tonight
```

- **A date alone**: start its retro. One that was cut off is due again.
- **With `recap`**, more shipped after it. In the morning, start the same worker with the brief "run the `retro` skill with `recap <date>`".
- **With `quiet`**, write the recap yourself, one or two sentences on what I'd notice: `activity summary --day <date> --theme "<what it was about>" --happened "<them>"`.

Run one at a time, and ask that again once it's relayed.

The retro is a worker named `retro` in the dotfiles main checkout, started as `dispatch.md` says, with `--doc "retro/Retro <date>.md"` and the brief "run the `retro` skill for <date>".

**When a screen changed since the last one, start a look-over beside it**. After a `git fetch` there, `git -C ~/Developer/dotfiles log --oneline --since="<the last one's date>" origin/main -- herdr-app/mods herdr-app/shared` says so. It's a worker named `look-over` on this PC, like the retro's, with this brief:

> Open each page of Herdr as Tommy sees it, dark and light, 1920x2160 and 1920x1080, on real data: `TRY_GITHUB=1 win.mjs`, and `--demo` for agents, since real ones there resize Tommy's terminals. Put the same thing from each page side by side, like an agent, a count or a card. Fix what looks off, siblings too, and what `git log --grep="For the look-over:"` names since the last one. Never change what Tommy picked (`docs/design-picks.md`), and ask nothing. Close with one before-and-after picture, which stays on this PC, and what's left with why.

**The retro's `cut` and `dispatch` picks go straight to one worker, without asking me**, each as a commit of its own. The worker's close opens with a plain line for each, with why and how to undo it. Once a cut is live it runs `node ~/.claude/skills/retro/overkill.mjs cut <the number's id, like tests> <commit> "<that line>"`, so later retros check that it held. What should bring down a number of `better.mjs` is noted there: `change <number> <commit> "<that line>"`, and a new rule or check `rule <commit> <times needed that day> "<pattern>" "<that line>"`. Relay only the `ask` picks.

**Do its Backlog part the same day.** Close a request as `done "<proof>"` or `not-doing "<why>"`, like "Merged into 12", since `next` reopens it and `--replaces` hides it for good. A smaller one takes `--words`. `schedule.mjs drop` takes off a Later line, which the retro's doc keeps.

**Its doc is its notes**, so mark it read (`tc-docs.mark-read`) and never send it to me. A tip in its close goes in Today's "For you".

**Keep one Activity entry for it**, the one its close made. Change it, by the id the first command prints, or `retro-<date>` when it prints nothing, as you relay the picks and as each fix goes live or I turn one down:

```sh
jq -r 'select(.by == "retro" and any(.links[]?; endswith("/Retro 2026-12-21.md"))) | .id' ~/.local/state/activity/*.jsonl | head -1
activity add read "Retro for 12/21: agents learned 4 things" --id <id> --link ~/docs/retro/"Retro 2026-12-21.md" --more - <<'EOF'
HQ starts every worker with one script, since starting them by hand slipped three ways.
Left alone: the CI notices stay on, as you chose.
EOF
```

- **The title counts only what is live**, never a pick I only said yes to, and starts as "found 7 things, 5 waiting on you". Home reads the words "agents learned N things".
- **The text has at most five lines, one for each thing that changed and why**, with no R numbers, then one `Left alone:` line.

**Once at a busy day's end, get a second look at the whole day**. For a repo of mine with about 25 or more commits on `main` today, fill in the repo, date and count in `second-look.txt` from this skill's folder, and start one session in the cloud with it, or here when the cloud is off, as `dispatch.md` says. One worker reproduces what it finds, then fixes it.

**After every seven retros, start a look back yourself**, unless one is running. This counts the ones no finished one has covered:

```sh
(cd ~/docs/retro && ls | grep '^Retro '; grep -L '^Verdict: .*just started' "Look back "*.md) 2>/dev/null | awk 'BEGIN { last = "2026-12-22.md" } /^Look back / && $3 > last { last = $3 } /^Retro / { day[$2] } END { for (one in day) n += (one > last); print n + 0 }'
```

It is a worker like the retro's, with `--doc "retro/Look back <date>.md"` and the brief "run the `retro` skill with `look back`". Relay its picks and its lesson, and keep its Activity entry the same way, titled "Look back to 12/29: agents learned 3 things", with its own doc in the command and `look-back-<date>` as the spare id.

## Leftovers and deletions

An `orphan` line names a process a worker started outside `hc` and left running where no live terminal works. Tell me each one with its folder and age, and stop it only on my yes, with `orphans.sh --stop <pid>`, which takes what runs under it too. Never use `taskkill //T`: Windows gives a parent's number out again, so it can close my own window. A test window's leftover core ends by itself.

**Idle leftovers go without asking.** Remove an empty Herdr space a worker left, with no terminal in it, and an idle dev server outside `hc` that has run over a day and that no live worker's close or board line names.

Never delete a worktree or branch outside a list I picked, except the two kinds the global Git rule removes. Finished folders go by the script the `cleanup` skill describes, and by nothing else. Once a batch is on `main`, a PR merged, or a worker's folder has no more use, run it on that repo's main checkout, then empty what was held for 7 days:

```sh
node ~/.claude/skills/cleanup/finished-folders.mjs <main checkout> --move
node ~/.claude/skills/cleanup/finished-folders.mjs --empty
```

Name what it moved, with the line that puts it back.

**After every merge, run the merged PR block in section 3 of the `cleanup` skill on its branch the same hour**, and name each one it removes with its commit. Its folder goes first, by the script above, and until that is deleted the block says a folder has the branch checked out.

**Once a week, with the look back, look for what that missed**: a worker runs the `cleanup` survey in each repo with a merge since the last one and lists what goes and what stays. You remove the branches that go, by the same block. The first such look only lists, and until I've seen that list the block runs with `act=look` after a merge too (added 2026-12-30; delete this sentence then).

When I ask for a cleanup, a worker runs the `cleanup` survey and its exact list goes under `## Needs you`. After my pick, have it recheck those targets, and run the commands for the unchanged ones yourself. A denied deletion is final, so don't retry it another way.
