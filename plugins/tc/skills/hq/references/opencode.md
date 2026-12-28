# OpenCode

## When you run in OpenCode

In OpenCode, set the shell tool's background flag on every `hc wait`, since a foreground command holds your turn for up to ten minutes before OpenCode moves it to the background.

When you run in OpenCode, give every worker your `OPENCODE_SESSION_ID` in its first prompt, and it posts with `opencode api session.synthetic --param sessionID=<your id> -d '{"text":"[from <name>] <note>","delivery":"steer"}'`, which lands between your tool calls, or wakes you when you're idle, marked as not mine. Never `session.prompt` for that, whose notes read as if I typed them. Relay what matters, since my window can show that note only as a label.

In OpenCode, compact yourself at the moment Context in `SKILL.md` names with `opencode api session.compact --param sessionID=$OPENCODE_SESSION_ID -d '{}'` and tell me in a line that you did.

Autopilot hears only this computer's keys and mouse in OpenCode, since the wait reads what I typed from a Claude Code transcript, so a message I send from another device doesn't count as being here.

OpenCode runs none of Claude Code's hooks, and its reminders are set another way, so do this yourself:

- **After a compaction or resume**, do what `session-start.sh` does in Claude Code: Read `SKILL.md` from its path, run `finished-workers.sh --apply` and update the board for what it ended or paused, and check that the session id on the board is still `$OPENCODE_SESSION_ID`.
- **Before you end any turn** with a child working, blocked, or starting, check that your background `hq-wait.sh` is still running, and read any close file left in `~/.local/state/hq/closes/`, which `wait-guard.sh` checks for a Claude Code HQ. With every child idle, run no wait.
- **Reminders** go through OpenCode's own scheduler, which wakes you when you're idle: `opencode api experimental.automation.create -d '{"sessionID":"<your id>","name":"<label>","trigger":{"type":"at","at":"in 20 minutes"},"action":{"type":"prompt","prompt":"<hc from=\"hq\"><what to do></hc>","to":{"session":"<your id>"}}}'`. A recurring one takes `{"type":"every","every":"1 hour"}` as its trigger. Keep each on the board's Reminders list with its `aut_` id, and end one with `opencode api experimental.automation.delete --param automationID=<aut id>`.

## A fresh HQ in OpenCode

`restart.sh` opens Mini in your own tab once Tommy exits OpenCode. For a successor in another tab, create its session on your model and variant with `opencode api session.create`, send `opencode api session.prompt --param sessionID=<id> -d '{"text":"I want HQ mode on. The board is at <path>.","skills":[{"id":"hq"}]}'`, and open it with `opencode mini -s <id>`.

## Starting an OpenCode worker

`start-worker.sh` starts only Claude workers, so do its steps yourself:

1. Check for room with `start-worker.sh --load` and in `hc ls` that no worker has the name, and make the worktree as `~/.claude/references/herdr.md` describes.
2. Move any close under the worker's name in `closes/` and `closes/seen/` to `closes-archive/` (`mkdir -p` it), as `<name>-<when>.md` and `<name>-<when>_seen.md`, since both can exist.
3. Create its session, which prints the id: `opencode api session.create -d '{"model":{"providerID":"openai","id":"gpt-6.3-astra","variant":"medium"},"location":{"directory":"<worktree>"}}' | jq -r .data.id`. The variant is the effort. Write the path like `C:/Users/me/repo`, since backslashes from Git Bash end in HTTP 400. `opencode models` lists other names.
4. When its plan will wait for my approval, add `"agent":"plan"` to that body, which blocks its edit tools. Its shell still runs, so the brief says to change no files before approval and to ask with its question tool, offering Approve and Change.
5. Make its doc, `~/docs/<name>/plan.md`, with the goal as its title and the opening `~/.claude/references/docs.md` shows, unless its subject has one. The brief names it as the worker's one doc and says to read `docs.md` and keep the first sentence under "Where it stands" at what it's doing now.

Run `start-worker.sh --reserve-opencode` just before sending the first message. Exit 3 means wait and retry. A pass reserves 20 seconds since Claude Code never lists this worker. Post with `opencode api session.prompt --param sessionID=<id> -d "$(jq -n --arg t "$msg" '{text: $t}')"`, since `--prompt` only fills the input box, then open it with `hc run --bg --outlive-parent --no-notify --name <name> --cwd <worktree> --label "tc.goal=<goal>" --label "tc.plan=~/docs/<name>/plan.md" opencode -s <session id>`. Check that turn is running with `hc wait <t> --timeout 20` and `hc read <t> --lines 20`.

In an OpenCode worker's brief, in place of the background CI watch in step 5 of `dispatch.md`, say to watch the run in the foreground, inside the same turn as the push, with `push-watch <branch> 480` and the shell tool's timeout at 600000, and to run it again each time it says CI hadn't finished. OpenCode moves a foreground command to the background after ten minutes at most, so one longer watch could let the turn end first. OpenCode reads idle as soon as a turn ends, so `finished-workers.sh` would end a worker whose run is still going in the background.

## Giving Astra a job

Astra stops at part of a request more often than Claude does, so its brief, besides what step 5 of `dispatch.md` asks:

- **numbers every part of the job**, and has the close say of each number whether it's done, with the check that shows it;
- **says when it's finished**: "Keep going until every number is done or blocked, and don't stop to report in between";
- **ends at a commit**, several small fixes included, and leaves out step 5's final review: "Once your checks pass, commit and stop, without a review or a push. HQ starts the review and sends you what it finds."
- **keeps the push authority for that kind of repo**, "Report first" included, and opens it with "Once HQ says Opus has read it and its findings are fixed,".

When the close leaves a number out, send it back at once, naming the number. End the worker as soon as its push is in, since an idle one holds memory the next one needs.

## Reaching an OpenCode worker

Post to an OpenCode worker through its server with `opencode api session.prompt --param sessionID=<id> -d '{"text":"<what to send>"}'`, using the session id on its board line. Start the text with `<hc from="hq">`, so an answer of mine you quote isn't logged as one I typed there. It lands as an ordinary prompt without touching the input box, so approvals can go this way too. The call returns once it's queued, so wait on the worker as usual. Its `"delivery"` is `"steer"` by default, which lands before the worker's next model call even mid-work, or `"queue"`, which waits until it finishes its current work, and `"resume":false` adds the message without starting the worker, for its next run; write "queued" on its board line until that run starts, so `finished-workers.sh` doesn't end it first. Its compaction goes through `opencode api session.compact --param sessionID=<id> -d '{}'`. Never use `hc send` for one.

Its question and permission cards are on its server too, so answer them there, also when one opened beside you. `opencode api session.form.list --param sessionID=<id>` shows an open question with its field keys and options, and `opencode api session.form.reply --param sessionID=<id> --param formID=<form id> -d '{"answer":{"<key>":"<value>"}}'` answers it. A permission prompt shows in `session.permission.list` and takes `session.permission.reply --param sessionID=<id> --param requestID=<request id> -d '{"decision":"once"}'`, or `always` or `reject`. An OpenCode worker that planned in the `plan` agent asks for approval with a question form. When I approve, switch it first with `opencode api session.switchAgent --param sessionID=<id> -d '{"agent":"build"}'`, then answer the form, so it builds with edits allowed; when I ask for changes, answer the form with them and leave it in `plan`. A plan that just ended its turn takes my approval through its server like any message, after the same switch.

## Its close

The `tc-context` plugin saves an OpenCode worker's last reply at the end of each finished turn to `~/.local/state/hq/closes/<name>.md`, text only, or a one-line notice for a turn that failed or was stopped, the way the hooks do for a Claude worker, so read it and move it to `closes/seen/` as `waits.md` says. OpenCode reports idle and never done, so `finished-workers.sh` counts an idle OpenCode worker with a close as finished unless its board line says a message is queued; keep "queued" on the line while one is. When there is no file, read the close from its server with `opencode api session.message.list --param sessionID=<id> --param order=desc --param type=assistant --param limit=1`, which is the turn's last reply, and take only its `text` items, since its reasoning and tool output would flood your context. Read its screen only when it is blocked.

Under a Claude Code HQ, an OpenCode worker can't send a cross-session message, so it is the one worker that types into your terminal: in place of step 5 of `dispatch.md`'s never-type line, tell it in the dispatch message to report mid-task with `hc send <your address> "<note>"`, giving it your `$HC_TERMINAL_ID`, since your terminal may carry no `hc` name.
