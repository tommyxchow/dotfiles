# OpenCode

## When you run in OpenCode

In OpenCode, set the shell tool's background flag on every `hc wait`, since OpenCode holds the whole turn on a foreground command and a two-hour wait would freeze you.

When you run in OpenCode, give every worker your `OPENCODE_SESSION_ID` in its first prompt, and it posts with `opencode api session.synthetic --param sessionID=<your id> -d '{"text":"[from <name>] <note>","delivery":"steer"}'`, which lands between your tool calls, or wakes you when you're idle, marked as not mine. Don't count on me reading that note in your window, where a synthetic entry can show only as a label; relay what matters.

In OpenCode, compact yourself at the moment Context in `SKILL.md` names with `opencode api session.compact --param sessionID=$OPENCODE_SESSION_ID -d '{}'` and tell me in a line that you did.

## A fresh HQ in OpenCode

In OpenCode, which has no `/hq` command, create the successor's session on your own model and variant with `opencode api session.create`, give it the skill and the board's path with `opencode api session.prompt --param sessionID=<id> -d '{"text":"I want HQ mode on. The board is at <path>.","skills":[{"id":"hq"}]}'`, and open it in the split with `opencode -s <id>`.

## Starting an OpenCode worker

OpenCode's interactive mode takes no model flag, so create the worker's session on that model first with `opencode api session.create -d '{"model":{"providerID":"<provider>","id":"<model>"},"location":{"directory":"<checkout>"}}' | jq -r .data.id`, which prints the session id. Write the checkout path with forward slashes, like `C:/Users/me/repo`, since from Git Bash a Windows path's backslashes reach OpenCode as invalid JSON and it answers with HTTP 400. `opencode models` lists the `<provider>/<model>` names. Add `"variant":"<effort>"` to that model object when the model's `variants` in `opencode api model.list` include the effort you picked. When the task's plan will wait for my approval under the global rules, also add `"agent":"plan"` to the body, which blocks the worker's edit tools until I approve. Its shell still runs, so tell it in the dispatch message to change no files before approval and to ask for approval with its question tool, offering Approve and Change.

An OpenCode worker runs `opencode -s <session id> --prompt "$msg"` in place of `claude …`, which opens the session you created on its model and effort.

## Reaching an OpenCode worker

Post to an OpenCode worker through its server with `opencode api session.prompt --param sessionID=<id> -d '{"text":"<what to send>"}'`, using the session id on its board line. The text lands in its conversation as an ordinary prompt without touching the input box, so approvals can go this way too. The call returns once the prompt is queued, not when the turn ends, so wait on the worker as usual. Its `"delivery"` is `"steer"` by default, which lands before the worker's next model call even mid-work, or `"queue"`, which waits until it finishes its current work, and `"resume":false` adds the message without starting the worker, for its next run. Its compaction goes through `opencode api session.compact --param sessionID=<id> -d '{}'`. An OpenCode worker takes everything this way, plain messages, approvals, form answers, and its goal, never through `hc send`, so none of it comes to me.

An OpenCode worker's question and permission cards are on its server, so answer them there and leave its input box alone. `opencode api session.form.list --param sessionID=<id>` shows an open question with its field keys and options, and `opencode api session.form.reply --param sessionID=<id> --param formID=<form id> -d '{"answer":{"<key>":"<value>"}}'` answers it. A permission prompt shows in `session.permission.list` and takes `session.permission.reply --param sessionID=<id> --param requestID=<request id> -d '{"decision":"once"}'`, or `always` or `reject`. An OpenCode worker that planned in the `plan` agent asks for approval with a question form. When I approve, switch it first with `opencode api session.switchAgent --param sessionID=<id> -d '{"agent":"build"}'`, then answer the form, so it builds with edits allowed; when I ask for changes, answer the form with them and leave it in `plan`. A plan that just ended its turn takes my approval through its server like any message, after the same switch.

## Its close

An OpenCode worker has no Stop hook, so read its close whole from its server with `opencode api session.message.list --param sessionID=<id> --param order=desc --param type=assistant --param limit=1`, which is the turn's last reply, and take only its `text` items, since its reasoning and tool output would flood your context, and read its screen only when it is blocked.
