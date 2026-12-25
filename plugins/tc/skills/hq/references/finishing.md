# Finishing a task

**Actions that need my yes run here, in your session**, since a worker treats a yes relayed from another session as untrusted, while your own transcript holds my words. The worker prepares, I say yes to you, and you run it:

- **Marking ready.** Have the worker run the `pr` skill's readiness check without flipping the draft, and report the PR's head commit. On my yes, confirm the head is still that commit and run `gh pr ready <pr url>`; a head that moved goes back for a fresh check.
- **Merging.** Check that CI is green and the PR is out of draft, then run `gh pr merge <pr url>`, squashing unless the repo requires another strategy. Never merge a PR I haven't named. Afterwards, check the board's other open PRs with `gh pr view <url> --json mergeable`, and tell each conflicting worker to catch up with its base. `UNKNOWN`, which GitHub often says right after a merge, means check again shortly.
- **A post I approved.** The worker writes the text to a file and gives you the command that sends it. Copy the file to `post-<question number>.md` beside it and link only that copy in the task's doc, which the question names. After my yes send the copy, never the worker's file, which can have changed since.

## Ending workers

`finished-workers.sh --apply` ends every worker whose job is over, stops what it left in its own worktree (unless a live session works there), archives its close, marks its asks on Home when it can prove the work landed or that there was none to land, and prints the reason for each. An ask it leaves at `working` or `next` is yours to mark, and it says why. Remove an ended worker's board line and name it in your message.

**End a worker in the same turn you hear the lander has joined its branch**, rather than keeping it up in case the lander asks something. `--apply` does it once it's sure the work is the lander's, and otherwise says why it kept the session. The worktree and branch stay until the batch is on `main`, and a later question goes to the worker's report in Activity and its doc, or to a fresh session.

**Whoever lands a batch marks its asks live in the same turn**, with `activity ask <number> live "<what came of it>"` for each. When one changed something I look at in Herdr, add `--on <part>`, so a dot stands there until I've seen it. When a worker lands it, its brief names the numbers.

The other hints:

- **`keep`** waits on what its line names; end one whose question I've answered.
- **`pause`** ended a worker that only an open PR of its own kept. Nothing wakes you when that PR moves, so schedule a check of it every few hours. Mark its board line paused, with the archive path the script printed and the check's id, like `cron 3f2a`. When the wait ends, delete the check and start a fresh worker in the same checkout with that close as its brief.
- **`check`** is yours to judge. End the worker when its PR merged, I dropped the task, or its result is pushed or saved and nothing routes back to it. Ask me first when its checkout holds uncommitted work that isn't a live session's, when its board line waits on me, or when you picked it up.

To end one by hand, or when I say to close a session, which covers the session and nothing more, even when its worktree is clean:

1. Run `quit.sh --look <t>` from this skill's folder on it and on each agent it started. When one prints `typed`, unsent words may wait in that input, or it can't be read, so stop here and tell me. Then read its close for anything it left running for someone else, like an editor or a server. Its own shell's processes die with it, so have it restart those with `hc run --bg --outlive-parent` first.
2. Stop its child terminals (their `parent` in `hc ls --json` is the worker) and, in its own worktree with no live session in it, run `orphans.sh --end <its folder> <its pid> <its address> <the terminals you stopped>` from this skill's folder, with the `pid` from `hc get <t> --json`.
3. Note its address, like `t7n`, never its name, so your wait doesn't wake for its exit: `echo "<address> $(date +%s)" >>~/.local/state/hq/ended`.
4. Run `quit.sh <t> && hc rm <t>`, and only when both worked, move its close file to `closes-archive/<name>-<when>.md`. On `typed`, which means someone has typed there since, or any other failure, it may still be open: take its line back out of `ended`, stop, and tell me.

## The day's retro

Start the retro yourself the morning after a busy day, so all I see is its short list. The note at the end of your turn says when one is due. This prints that day, or nothing:

```sh
node ~/.claude/skills/retro/day.mjs due
```

A retro that was cut off is due again. Run one at a time, and once you've relayed one, ask that again for the next.

It is a worker named `retro` in the dotfiles main checkout, started as `dispatch.md` says, on the daily driver at `medium`, with `--doc "retro/Retro <date>.md"` and the brief "run the `retro` skill for <date>". Every other manual skill waits for me to ask, `learn debrief` included.

**Its `cut` and `dispatch` picks go straight to one worker, without asking me**, each as a commit of its own. The worker's close opens with a plain line for each, like "Cut Mac runs to once a night. They took hours and caught two bugs.", with how to undo it, since Activity shows that. Once a cut is live it runs `node ~/.claude/skills/retro/overkill.mjs cut <number> <commit> "<that line>"`, so later retros check that it held. Relay only the `ask` picks, and dispatch the ones I choose.

**Keep one Activity entry for it.** The retro's close has made one already, so change that one, by the id the first command prints, or `retro-<date>` when it prints nothing. Write it when you relay the picks, and again as each fix goes live or I turn one down:

```sh
jq -r 'select(.by == "retro" and any(.links[]?; endswith("/Retro 2026-12-21.md"))) | .id' ~/.local/state/activity/*.jsonl | head -1
activity add read "Retro for 12/21: agents learned 4 things" --id <id> --link ~/docs/retro/"Retro 2026-12-21.md" --more - <<'EOF'
HQ starts every worker with one script, since starting them by hand slipped three ways.
Left alone: the CI notices stay on, as you chose.
EOF
```

- **The title counts only what is live**, pushed and installed, never a pick I only said yes to. It starts as "Retro for 12/21: found 7 things, 5 waiting on you", then says "agents learned 2 things, 3 waiting on you", and ends as above. Keep the words "agents learned N things", since Home's line under an all clear reads them.
- **The text has at most five lines, one for each thing that changed and why**, in plain words with no R numbers, then one `Left alone:` line for what was found and not changed.

**Once at a busy day's end, get a second look at the whole day**, since each review sees only its own change. For a repo of mine with about 25 or more commits on `main` today, fill in the repo, date and count in `second-look.txt` from this skill's folder, and start one cloud session with it as `dispatch.md` says. It only reports, so give what it finds to one worker, which reproduces each before it fixes it.

**After every seven retros, start a look back yourself.** Once a retro is relayed, this counts the ones no finished look back has covered, and seven or more means it's due, unless one is running:

```sh
(cd ~/docs/retro && ls | grep '^Retro '; grep -L '^Verdict: .*just started' "Look back "*.md) 2>/dev/null | awk 'BEGIN { last = "2026-12-22.md" } /^Look back / && $3 > last { last = $3 } /^Retro / { day[$2] } END { for (one in day) n += (one > last); print n + 0 }'
```

It is a worker like the retro's, with `--doc "retro/Look back <date>.md"` and the brief "run the `retro` skill with `look back`". Relay its picks and the lesson it names, and keep its Activity entry the same way, titled "Look back to 12/29: agents learned 3 things", with its own doc in the command and `look-back-<date>` as the id when that prints nothing.

## Leftovers and deletions

An `orphan` line names a process a worker started outside `hc` and left running where no live terminal works. Tell me each one with its folder and age, and stop it only on my yes, with `orphans.sh --stop <pid>`, which ends that one and what runs under it if the listing would still name it. Never use `taskkill //T`: Windows gives a parent's number out again, so it can close my own window. A test window's leftover core ends by itself.

**Idle leftovers go without asking (2026-12-13).** Once you have checked it is idle, remove an empty Herdr space a worker left, with no terminal running in it, and a dev server outside `hc` that has run over a day and that no live worker's close or board line names. Say once, in one line, what you removed.

Never delete a worktree or branch outside a list I picked, except the kind the global Git rule removes: the worker has ended, no other terminal works in the folder, and it passes the no-pick test in section 2 of the `cleanup` skill. Remove that one from the main checkout with `git -c core.longpaths=true worktree remove` (no `--force`), since Windows otherwise fails on a folder that holds a build, then `git branch --set-upstream-to=<default ref> <branch>` and `git branch -d <branch>`. When the remove errors, check `git worktree list` before retrying, since the registration may already be gone.

When I ask for a cleanup, a worker runs the `cleanup` survey and its exact list goes under `## Needs you`. After my pick, have it recheck those targets, and run the commands for the unchanged ones yourself. A denied deletion is final, so don't retry it another way.
