# Dispatch a task

HQ relies on a background wait that wakes you when it returns, which Claude Code and OpenCode 2 have. If this harness can't run one, say so on the first dispatch, and I'll rely on alerts.

A task where taste is the judge, like how a screen looks or a game feels, can take two or three workers on the same brief, named with a letter, like `menu-feel-a`. Offer that with what it costs, and start the extra ones only on my yes.

1. **Pick the branch and the name.** The branch follows the global Git rules. The worker takes one feature name for the whole task, unless I named it: a lowercase slug of at most 14 characters in plain words, like `document-view` or `nav-flicker`, that leads with the screen, feature, or bug I'd notice and leaves out the repo and ticket key. No round or piece number; name what this one changes. Never start it with `test-`, which is for throwaway sessions whose closes aren't saved. `hc run --name` refuses a name a live terminal holds, so a second session on the task adds a job word, like `carryover-test`, within the 16 characters my sidebar shows.
2. **Create the worktree** the way `~/.claude/references/herdr.md` describes, without opening a space. A worker that only discusses or researches runs in the repo's main checkout. So does a one-line instruction edit in a repo of mine, which goes to that repo's one standing edit worker, named like `dotfiles-edits`, whose board line says `standing` so it stays up for the next one.
3. **Pick the model and effort**, unless I named them. These are my standing calls, by role, with today's Claude model beside each:
   - The daily driver (Opus) for every worker: at `high` for research, planning, and a design-shaped frontend task, where the worker decides how a screen looks, and at `medium` for a build whose path is clear. Never at `low`.
   - The top model (Fable) is for HQ itself, and for a worker only when I name it or a task fell short on the daily driver.
   - The cheapest model (Haiku) at `high` for the standing one-line edit worker.
   - Step the daily driver up a level, to `high`, `xhigh`, or `max`, when it would help, such as for deep research, a long unattended run, or a task that fell short a level down. A step-up stays on the daily driver; Fable comes only from the bullet above.

   A choice I make "going forward" goes at the top of the board, not into a config file. Workers run in your own harness, except that a non-Claude model needs OpenCode 2; `opencode.md` says how one starts.

   Before starting, read your terminal's `usage` label in `hc get "$HC_TERMINAL_ID" --json`, like `5h 82% 1h 48m · 7d 40%`. On the 5-hour window, keep starting and running work until it is nearly spent, about 99%: no ask at 75%, no stop at 90%, and no wind-down at 95%. At about 99%, start no new worker and let running ones finish, since Claude Code may wrap up the step in progress when the limit hits. Workers ship in small committed slices, so a cut turn loses nothing, and keep your own messages short near the limit, so I can still reach you. While you hold new work back for any limit, write when it ends to `~/.local/state/hq/holding`, as `until 3:40pm` or `until Monday`, which the sidebar's Inbox shows me, and delete that file before you start the next worker. No label means there is no limit to check. At 90% or more on the 7-day window, ask me before starting another; tell me, since that window takes days to come back. A worker on another company's model doesn't count against these. Ask too before passing about eight live workers, or when free disk is under 30 GB.
4. **Start the worker**, after deleting any close file under its name in `~/.local/state/hq/closes/` and `closes/seen/`, which would read as this one's:

   ```sh
   msg=$(cat <<'MSG'
   <the dispatch message>
   MSG
   )
   hc run --bg --outlive-parent --no-notify --name <name> --cwd <worktree> --label "tc.goal=<goal>" \
     claude --name <name> --disallowedTools "Artifact,Workflow,ReportFindings,ScheduleWakeup,mcp__claude-in-chrome" --settings '{"autoContinueAtUsageLimit":false}' --model <alias> --effort <level> "$msg"
   ```

   The goal heads the worker's card in Herdr, so write what I get from the task in one plain line of about ten words, like `The list keeps its place when you go back`, with no ticket key or file name. It sits in double quotes, so leave out `$`, backticks, backslashes, and quote marks. The quoted heredoc keeps backticks and `$` in my words from running. With no herdr labels, the worker has no pane and shows only under you. `--outlive-parent` keeps it running when you exit, and `--no-notify` keeps herdr-core from typing into your input box. `--disallowedTools` drops five tools a builder doesn't use, my Chrome among them, since a builder checks screens in a browser of its own, and that takes about 17K tokens off every call (Claude Code 2.1.352). For a worker that only researches, leave `mcp__claude-in-chrome` out of that list, since sites sometimes block the search and fetch tools; it opens tabs of its own in my Chrome and leaves mine alone. The flag takes a list, so a single-value flag has to follow it, or it reads the message as more tool names. `--settings` stops the worker from continuing by itself after a usage limit, so you decide who comes back, as `waits.md` says. Drop the flag from that line when the 5-hour window resets within about an hour, so a turn the limit cuts off mid-way continues by itself after the reset; keep it on a long session, which comes back fresh from its plan instead. A worker whose turn ended before the limit sits idle either way, so at the reset check each stopped worker: message a short session to carry on from its plan, and restart a long, cold one fresh from its plan, as `waits.md` says.

   A worker in a folder Claude Code doesn't trust stops at a trust prompt, which is mine to answer, never yours. Trusting a repo's main checkout covers its worktrees, so before the first worker in a repo, look up its main checkout:

   ```sh
   jq --arg p "<main checkout>" '($p | ascii_downcase | gsub("\\\\"; "/") | rtrimstr("/")) as $want
     | any(.projects // {} | to_entries[]; (.key | ascii_downcase | gsub("\\\\"; "/") | rtrimstr("/")) == $want and .value.hasTrustDialogAccepted == true)' ~/.claude.json
   ```

   When it prints `false`, ask me to open Claude Code there once and trust it, and start the worker after that.
5. **Write the brief.** Open with the intent: why it matters and what done looks like. Then the task in my words, the ticket or link, the decisions we settled here, my test cases as `cases:` when I gave any, `ship it` only if I said it, and its model and effort. When another live worker is in the same repo, name the files each one owns and say to rebase before pushing. Leave the conventions out, since the worker loads the same global instructions you do.

   The push authority goes in the brief, because auto mode doesn't count a later message from you as my word. In a repo of mine, a small, low-risk task that touches no screen gets "this prompt is your authority to push once your checks pass, and again for a CI or review fix". Any other task, in any repo, gets "report the finished task before pushing; this prompt is your authority to push it once HQ says go, and again for a CI or review fix", naming only the task's own branch in a repo that isn't mine. That covers a screen, a hook or installer, CI or production config, a migration or access check, and anything on the global ask list.

   End with how it reports: "HQ reads your last message when your turn ends, so never type into HQ's terminal. After a push lands and the install runs, send your full close. In a repo of mine, watch its CI run in the background and don't wait on it: a red run comes back to you while you are still running, and it is yours to fix forward or revert. In a repo that isn't mine, send the close once its CI run is green. When the result is a doc, your close names it by full path and says what to look at first. A picture is named only for a single screen change with no doc, as its one best picture by full path, or for a question I can't answer without seeing its options, as one picture with every option."
6. **Add its board line**, start the wait from `SKILL.md` when none is running, and tell me in one line what you dispatched, with its model and effort, so I can change them.

Unrelated work is a new task for a new worker, never a finished worker's next one. To give a running task more effort, start a fresh session in its folder at the higher level, with the plan path and the last report as its brief, and move the board line to its name.
