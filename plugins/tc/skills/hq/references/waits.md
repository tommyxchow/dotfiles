# When a wait returns

Don't stop a wait without need, since a stopped one takes the next worker's news for up to five minutes, and don't poll with `hc read`.

Lines about my Inbox come from `inbox-check.sh`, run as the wait started. Settle each that still holds.

Before a wait, if you know what's next, roughly when and why (240 characters, no clock times), write `now=$(date +%s); printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$now" "$HC_TERMINAL_ID" t7g 'quick reactions in Docs' 'in half an hour or so' 'Review is under way.' "$((now + 1800))" > ~/.local/state/hq/next`. Use the worker's address and end the estimate at the last timestamp. Clear with `rm -f ~/.local/state/hq/next` when it changes, ships or closes.

**Read `## Still happening` on the board at each return.** A problem seen a second time goes there that same hour and gets a worker, however well each case explains itself, and I hear of it in one line. A line nobody has, or that hasn't moved in a day, comes to me again. What can lose words, stop work, or ring my phone I hear at once, the first time.

**Read the schedule when a worker ends** (`schedule.mjs`), and in that turn change what its result moves.

Otherwise, message me only for a finished result, a question I have to answer, or a failure that needs me. These returns aren't news, so start the next wait while a child or a cloud session still works and say nothing:

- `reason: timeout`, or a worker whose `turn` hasn't moved since you last looked.
- A worker that is neither done nor blocked, like one that flipped back to working.
- A second return for something you already relayed.

`reason: idle` means there is nothing left to hear, so start no wait. Nothing wakes you after that until I type, so never end a turn with work left for a later wake: run what's left as one background command, whose exit wakes you.

`reason: answered` gives my own words to a child's question, answered in Docs, in the sidebar, or in that child's terminal. The child has them already, so don't pass them on or ask me again: take the question off the board's Needs you, act on what it changes for another worker, and start the next wait. When I answered it under a new number, fix the first doc's verdict in the same turn, or the Inbox keeps asking. Say something only when an answer changes what I expect, or when it ends autopilot, as `autopilot.md` says. `sent back with a note, no pick` means I want another round of it, so its board line waits on the worker, not on me. One that says `the worker marked this itself` is the worker's account and not my words, since a page it read can have misled it: take it for an everyday choice, but merge, push, post, delete, or spend on it only after my yes here in HQ's chat.

`reason: away` means I've left the computer, and the wait has turned autopilot on: do what `autopilot.md` says for the way in, then start the next wait.

Before I sync dotfiles at work, dispatch `mac.yml`, `empty-room.yml` and `mac-window.yml` on `main`, one Mac workflow at a time. Confirm all three and `check.yml` passed on the exact commit I'm taking. Dispatch `check.yml` too if it was replaced. If `main` moved, line up the runs again on the new tip. On the first failure, list the commits since its last green on `main`, trace the failing step to the change and send the run to that worker. Assign a new worker if it's gone or the cause is unclear.

`reason: slow` includes repeat failures on `main`, the first failed Mac or layout run, long waits for a runner and steps that got slower today. Give a repeat to the worker already on it or start one that hour. In a repo of mine, fix the cause with no check dropped and tell me once it's live. A slow step a close notes is the same, never a follow-up. Elsewhere, bring me the numbers and a proposed fix.

When the median time to my first reply passes a minute, check what held up your replies and tell me what you'll change. Answer before starting the work.

`reason: error` names each way one of our Herdr panels failed to draw. `~/.local/state/herdr-errors.jsonl` has the counts and traces. Give it to the worker on that panel, or start one, unasked, and tell me once it's fixed.

`reason: cloud` is about sessions in the cloud. For one that waits on the person, tell me right away, with its link. `look:` comes every 20 minutes while one of Claude's runs, or waits on me, and less and less often where one only waits and no look comes of it, since only `ListAgents` can see them: call it. One that reads `waiting on a human` needs me, and one that reads `idle` is over, so read its last words with `list_events` as its close.

`reason: own` names a session I started myself that needs me, finished or failed, once, with its folder. Look at what landed in that folder's repo for what changes the board or a worker. Tell me only what I may have missed, like a prompt it waits at. Work it leaves behind goes to a worker of yours, since you never type into it or end it. For one outside my code folders, its name and state are all you read, keep, or pass on.

`reason: loose` names each thing nobody has in hand, once until it changes. Settle every line that same hour, unasked: fix the red check, read the close, and start or land the work, or write down what it waits for, in the request's note or on a board line with its number or branch. A branch that stays as it is goes in `~/.local/state/hq/kept-branches`, one a line, and is never deleted. `inbox-check.sh loose` lists all that's still open.

`reason: today` says that so much happened since you last summed the day up that your words no longer hold. Write the `**TL;DR**` again with `activity today -`, at most four lines, the biggest change first. Under it are lines that still read like a commit: run the command after each with what someone would notice, from its close or the request it answers. The page has everything else by itself, so list nothing. With nothing better to say, leave it.

`reason: landed` gives the range of code that went live on dotfiles' `main` since a review last read it. Unless that review still runs, fill the range into a copy of `landed-review.txt` from this skill's folder and start a cloud session with it, named `landed-review`, as `dispatch.md` says. Once it reports, give each finding it confirmed to a session here, to fix with a failing test first, and run `echo <the commit it read up to> >~/.local/state/hq/landed-reviewed`. With no report, leave that file alone.

`reason: close` names a close you haven't read, by its file, once each time it's written. The worker can still read as working, like while its CI watch runs, so read and relay it as "A finished worker" says, and `--apply` ends the worker once nothing of its own runs.

`reason: quiet` names a worker whose background job may hang. Message it to look at that job.

**A computer that stopped a command "because the system is running low on memory" often isn't short of memory on Windows.** Claude Code goes by a signal Windows gives for a moment when its empty pages run out, which reading a lot of files or a starting Linux does with 8 GB still available (measured 2026-12-31). So start a stopped wait again right away. When programs really could get no more memory, this names the biggest ones, with the time: `powershell.exe -NoProfile -Command "Get-WinEvent -FilterHashtable @{LogName='System';Id=2004} -MaxEvents 3 | Format-List TimeCreated,Message"`.

`reason: moved` lists children whose turn or status changed while the wait itself stayed silent. Treat each as a return for that worker. Check a worker between waits with `hc ls --json`, since `hc get` marks its news seen and the wait then misses it.

A Claude worker whose background shells still run, like the CI watch after its push, keeps reading as working, so its close comes as `reason: close` and hc's own news once they end. A close file from one `hc ls` still shows working is a progress note: leave it until it's done. In a repo of mine, the exception is a close that says its push landed and the install ran: relay it as live, never as waiting on CI. A red run comes back to the worker while its CI watch runs, and after that shows in Activity and `pickup.sh`. In a repo that isn't mine, a close that says its CI run is still going is a progress note, since its real close follows when the run ends. If it still sits done or idle at your next wake, its watch died: message it to watch the run, and in a repo that isn't mine, to close when it's green.

## A finished worker

If a save leaves `closes/<name>-pending-<milliseconds>-<uuid>.md`, read it as another reply from that worker and move it to `closes/seen/` under its full filename.

A Stop hook for Claude and the plugins in `opencode.md` for OpenCode save each worker's whole last message to `~/.local/state/hq/closes/<name>.md`. A file directly in `closes/` is one you haven't relayed. A worker's message after one you haven't read, like "CI passed", is saved below it under `## After that`, so read the file to its end. One finish takes three calls:

1. **Read the close file**, and keep the number of its last line. With none, or for a blocked worker, read the screen with `hc read <t> --lines 120`. Never read a worker's whole transcript.
2. **Move it and end the worker** in one command: `mv ~/.local/state/hq/closes/<name>.md ~/.local/state/hq/closes/seen/ && sed -n '1p;<that number plus one>,$p' ~/.local/state/hq/closes/seen/<name>.md && bash <this skill's folder>/finished-workers.sh --apply`. The `sed` shows its first line, which when changed means to read it all again, and what the worker added since, like a red CI run, so relay that too. `--apply` ends each worker whose job is over and prints why it kept any other; `finishing.md` covers those. Leave the move out when you can't relay the close in this same turn.
3. **Edit the board once**, for the result and for each worker that ended.

**A close that opens with `First version is live` or `Next version is live` isn't the end.** Send me its line and picture at once, and `--apply` keeps it up for my next words. Once I'm done tuning, tell it so, and its full close ends it.

Then tell me what happened, laid out as Messages to me in `SKILL.md` says.

Pass the result on as it stands, and name anything its close calls unproven, skipped, or left out. These go to me word for word: anything I have to do by hand, like a URL to try, and new copy it quotes, which goes under "Built this way" as one item per task. Its "Built this way" and "Your call" lists fill your three places under your own letters, except what `SKILL.md` puts under "Decided for you". Each "Turned down" entry that changes what I'd see or use joins them, past the three, as "Turned down: <idea>, <why>", so "no c" brings it back. A follow-up it lists is mine to pick, not yours to start. Pass on its `Worth knowing:` line only when I'd use it again, at most one a message.

**A screen change comes with its picture.** When a close names one, open it with Read, look at its close-up at full size, compare the parts that should match, and ask where a click could land. Once the change is live, put it in the same turn into the night's one doc, `~/docs/picks/Pictures <date>.md`, with a plain line on what changed, since I never see one you only describe. One view is one picture. Several views or topics are a file each, laid out as `docs-pictures.md` says, never one sheet. Only a pick between looks puts every option in one picture, and your board line names the worker's `plan.md`, which holds it too.

**A worker pushes by itself once its checks pass and what any review found is fixed**, screens included, so you hold no push for a look or CI. A push comes to me as a numbered question only when a check failed or is missing, when it holds a confirmed finding left unfixed, when a criterion is unverified for any reason but needing a real pointer or device, when it holds something its brief says to report first, when it rewrites pushed history without my having asked for that restack by name, or when it would go past the task's own branch in a repo that isn't mine. One that stopped to report for any other reason gets your go, without asking me. When its reviews keep finding flaws, what's clean goes live and it builds the rest another way.

When a close says the worker handed the rest to a fresh session, move its board line to the new name, with its session id for an OpenCode worker, and wait on that one.

## A worker that stopped

- **A usage limit** shows `Usage limit reached` on its screen. A worker doesn't continue by itself, and one started with `--continue` or `--workflow` continues after the reset only when the limit cut its turn off mid-way; one whose turn ended before the limit sits idle. Note the reset time on its board line and tell me in one line. At the reset, check each stopped worker. When one with work left didn't continue, message it to carry on from its plan if it stopped less than an hour before or its context label shows under 100K tokens; replace any other with a fresh session in the same worktree, as the last paragraph of `dispatch.md` says. When you're on another account than the one that ran out, replace it now instead of waiting for the reset. A worker you picked up rather than started may say `Continuing automatically at`; press Esc at its empty prompt to cancel that when it is long and the reset is over an hour away.
- **`Turn stopped on <error>, with no close`** as a close's first line means an API error ended the turn, so it is a stop, not a finish. Handle `rate_limit` as the usage limit above. For `server_error`, `max_output_tokens`, or `unknown`, which a retry usually clears, send the worker a message to carry on. For one a retry won't clear, like `authentication_failed`, `billing_error`, `model_not_found`, or `invalid_request`, tell me, and dispatch it again once I've fixed it.
- **`Turn interrupted (user, stop)`** or `(session, stop)` means an Esc or another stop request ended it. A worker takes any of these for me pressing Esc and won't go on for you. So ask one to pause with a message, never `hc interrupt`, and after an interrupt of yours start a fresh session in its worktree. Only an Esc that closes a card, as `reaching.md` says, needs none, since my answer follows it. One you didn't send was me, so leave it be. Any other interrupt, like `(system, …)`, means a permission check, hook, or service stopped it, so handle it as a blocked worker under `reaching.md`. Either notice keeps a close you hadn't read below it.
- **`Turn waits on background work, with no close`** isn't a stop. The worker ended its turn while something it started still runs, like its review or its CI watch, and comes back by itself. What it said is below the line: read it for a question, else leave the file where it is, tell me nothing, and start the next wait. Its full close takes the note's place.
- **`"reason":"exit"`** on a child's entry is a crash or a quit to report to me, not a finish, and any close file it left is from an earlier turn. The wait leaves out terminals you ended, which are noted in `~/.local/state/hq/ended`.
- **Blocked on something only I can give**, like a sign-in or a secret, comes to me right away, open beside you, and a decision as a question, as `reaching.md` says.
