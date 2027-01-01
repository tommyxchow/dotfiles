# OpenCode

## When you run in OpenCode

In OpenCode, set the shell tool's background flag on every `hc wait`, since a foreground command holds your turn for up to ten minutes before OpenCode moves it to the background.

When you run in OpenCode, give every worker your `OPENCODE_SESSION_ID` in its first prompt, and it posts with `opencode api session.synthetic --param sessionID=<your id> -d '{"text":"[from <name>] <note>","delivery":"steer"}'`, which lands between your tool calls, or wakes you when you're idle, marked as not mine. Never `session.prompt` for that, whose notes read as if I typed them. Relay what matters, since my window can show that note only as a label.

In OpenCode, compact yourself at the moment Context in `SKILL.md` names with `opencode api session.compact --param sessionID=$OPENCODE_SESSION_ID -d '{}'` and tell me in a line that you did.

Autopilot hears only this computer's keys and mouse in OpenCode, since the wait reads what I typed from a Claude Code transcript, so a message I send from another device doesn't count as being here.

OpenCode runs none of Claude Code's hooks, and its reminders are set another way, so do this yourself:

- **After a compaction or resume**, do what `session-start.sh` does in Claude Code: Read `SKILL.md` from its path, run `finished-workers.sh --apply` and update the board for what it ended or paused, and check that the session id on the board is still `$OPENCODE_SESSION_ID`.
- **Before you end any turn** with a child working, blocked, or starting, check that your background `hq-wait.sh` is still running, and read any close file left in `~/.local/state/hq/closes/`, which `wait-guard.sh` checks for a Claude Code HQ. With every child idle, run no wait.
- **Reminders** go through OpenCode's own scheduler, which wakes you when you're idle: `opencode api experimental.automation.create -d '{"sessionID":"<your id>","name":"<label>","trigger":{"type":"at","at":"in 20 minutes"},"action":{"type":"prompt","prompt":"<hc from=\"hq\"><what to do></hc>","to":{"session":"<your id>"}}}'`. A recurring one takes `{"type":"every","every":"1 hour"}` as its trigger. Keep each on the schedule with its `aut_` id as `--cron`, and end one with `opencode api experimental.automation.delete --param automationID=<aut id>`.

## A fresh HQ in OpenCode

`restart.sh` opens Mini in your tab once I exit. For another tab, create the session on your model and variant with `opencode api session.create`, send `opencode api session.prompt --param sessionID=<id> -d '{"text":"I want HQ mode on. The board is at <path>.","skills":[{"id":"hq"}]}'`, then open `opencode mini -s <id>`.

## Starting an OpenCode worker

```sh
bash <this skill's folder>/start-worker.sh --opencode <provider>/<model> --screen|--no-screen --repo <checkout> <name> <brief file> <effort> "<goal>"
```

It works like a Claude start, only where `~/.local/state/hq/builders.md` is, opens the worker in Mini with tool calls shown, and says its session id for the board line. `opencode models` lists the names, and the effort is the model's variant. Add `--plan` when its plan will wait for my approval, which blocks its edit tools; the brief then says to change no files before approval and to ask with its question tool, offering Approve and Change. Use plain `opencode` for the full window.

Post with `opencode api session.prompt --param sessionID=<id> -d "$(jq -n --arg t "$msg" '{text: $t}')"`. Check with `hc wait <t> --timeout 20` and `hc read <t> --lines 20`.

If an OpenCode worker's turn ends while its own `push-watch` still runs, `finished-workers.sh` sees an idle worker and ends it.

## Reaching an OpenCode worker

Post to an OpenCode worker through its server with `opencode api session.prompt --param sessionID=<id> -d '{"text":"<what to send>"}'`, using the session id on its board line. Start the text with `<hc from="hq">`, so an answer of mine you quote isn't logged as one I typed there. It lands as an ordinary prompt without touching the input box, so approvals can go this way too. The call returns once it's queued, so wait on the worker as usual. Its `"delivery"` is `"steer"` by default, which lands before the worker's next model call even mid-work, or `"queue"`, which waits until it finishes its current work, and `"resume":false` adds the message without starting the worker, for its next run; write "queued" on its board line until that run starts, so `finished-workers.sh` doesn't end it first. Its compaction goes through `opencode api session.compact --param sessionID=<id> -d '{}'`. Never use `hc send` for one.

Its question and permission cards are on its server too, so answer them there, also when one opened beside you. `opencode api session.form.list --param sessionID=<id>` shows an open question with its field keys and options, and `opencode api session.form.reply --param sessionID=<id> --param formID=<form id> -d '{"answer":{"<key>":"<value>"}}'` answers it. A permission prompt shows in `session.permission.list` and takes `session.permission.reply --param sessionID=<id> --param requestID=<request id> -d '{"decision":"once"}'`, or `always` or `reject`. An OpenCode worker that planned in the `plan` agent asks for approval with a question form. When I approve, switch it first with `opencode api session.switchAgent --param sessionID=<id> -d '{"agent":"build"}'`, then answer the form, so it builds with edits allowed; when I ask for changes, answer the form with them and leave it in `plan`. A plan that just ended its turn takes my approval through its server like any message, after the same switch.

## Its close

If a busy save leaves `closes/<name>-pending-<milliseconds>-<uuid>.md`, read it as another reply from that worker and move it to `closes/seen/` under its full filename.

`tc-mini` in Mini and `tc-context` in the full window save each finished turn's last reply to `~/.local/state/hq/closes/<name>.md`, text only, or a one-line notice if it failed or stopped. Read it and move it to `closes/seen/` as `waits.md` says. OpenCode reports idle and never done, so `finished-workers.sh` counts an idle OpenCode worker with a close as finished unless its board line says a message is queued; keep "queued" on the line while one is. When there is no file, read the close from its server with `opencode api session.message.list --param sessionID=<id> --param order=desc --param type=assistant --param limit=1` and take only its `text` items, since reasoning and tool output would flood your context. Read its screen only when it is blocked.

Under a Claude Code HQ, an OpenCode worker can't send a cross-session message, so it is the one worker that types into your terminal, with the `hc send` line the script puts in its brief.
