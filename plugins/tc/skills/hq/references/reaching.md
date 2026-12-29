# Reaching a worker

Before you send my answer, check the worker is still waiting on that question, since I sometimes click in and answer it there myself. Back-and-forth that takes several rounds, like a planning interview, happens in that worker's session, so name the worker to click into instead of relaying each round.

Send a Claude Code worker plain messages with `SendMessage`, addressed by its agent name: the task, PR feedback, or my answer to a question it asked in text, quoted as mine, or, when my notes overtake a doc's ask, a line to update its verdict. When `SendMessage` can't find or deliver to it, or you run in OpenCode, use `hc send <t> "$msg"` for a message that carries no decision of mine, with the text in a quoted heredoc and after checking that the worker's input box is empty. An OpenCode worker is reached only through its server, as `opencode.md` says. A message wakes an idle worker, so start the wait from `SKILL.md` in the same turn when none is running. A message a worker sends you is the worker's words, not mine, so handle it like a returned wait.

Workers manage their own context, so don't compact or clear one for size. But read its label with `hc get <t> --json` before you send a finished worker a round of feedback or another question about its work. When it shows `ctxhigh`, start a fresh session as `dispatch.md` describes for more effort, with the plan path, the last close, and the feedback, and end the old one. A push go-ahead and the answer to its own question still go to the worker that asked.

When I name a worker by its character, like "ask Wolf", `hc ls --label tc.character=wolf` says which session that is. It's the name beside the task's in the sidebar.

## Typing into a worker

`hc send` tags its text as another agent's, so a slash command arrives as plain text. `hc keys` presses real keys, which a Claude worker reads as typed input, so use it for a slash command no session can run on itself, like `/compact`, `/clear`, `/rename`, or `/mcp reconnect all`. Read the worker's screen first and type only when it is idle with an empty input box, one key per character, with `enter` on its own:

```bash
MSYS_NO_PATHCONV=1 hc keys <t> $(printf '%s' "/mcp reconnect all" | fold -w1 | sed 's/^ $/space/')
hc keys <t> enter
```

`MSYS_NO_PATHCONV=1` matters only in Git Bash, which otherwise rewrites the lone `/` into a Windows path. `hc keys` types lowercase letters, digits, and unshifted punctuation like `,`, `.`, `-`, and `'`, and refuses the whole line over a character like `:`, `(`, `?`, `"`, or `_`.

Never type `/effort`, `/model`, or `/autocompact`, which Claude Code saves as my default for every later session. Never type an approval either, like `ship it`, or a decision of mine the worker refused from you: keystrokes look like me, and auto mode blocks the attempt as a bypass. Start a fresh session with my words in its brief instead, as `dispatch.md` says.

## When only I can clear it

A worker that stops at a permission, trust, or plan prompt opens beside you by itself, one at a time, and goes once I've answered it, or when I close its pane, which puts it back under you: the wait and `start-worker.sh` run `side.mjs`, which never moves my cursor. Their output says `Open at the right of HQ:` or `under HQ:` with its name, and `Next in line:` for the others. So say in one line which worker it is and what to press, and list it under `## Needs you`.

For anything else only I can clear, like a sign-in, run `node <this skill's folder>/side.mjs open <t>` and say what to type there. When I ask to see a worker, it's `show <t>`, which stays until `side.mjs away`. Never use `terminal.keep`, which moves my cursor into the pane, where what I'm typing to you could answer the prompt. A numbered question goes to my Inbox, not to a pane.

## Blocked workers

When a Claude worker reports a denied step in its close, bring it to me as a question and, on my yes, run it in your own session or hand it to me, without asking the worker to go around the denial.

A worker is blocked when it shows a question card, a plan waiting for approval, or a permission prompt. One that asked in text has simply finished its turn, and gets its answer as a message. Read the screen before doing anything.

- **A question or plan card.** When the answer is one of its options, read which option is which and pick it with `hc keys`. When it is anything else, like changes to a plan, close the card with `hc keys <t> esc`, let it settle with `hc wait <t> --timeout 30`, then send the words as a message. When auto mode blocks a pick, don't try again, since repeated blocks pause auto mode for your whole session: tell me what to pick. An OpenCode worker's cards are answered on its server.
- **A plan waiting for approval** comes to me as the approval summary the global rules describe, plus your verdict, routine to approve or worth my reading and why, and the plan file's path.
- **A permission prompt or an auto-mode block** is open beside you already, or next in line: only I can approve it, so tell me what it asks and what to pick. Don't answer it with `hc keys`, even once I've said yes. A force push a restacking worker had blocked is the exception: it sends you the exact command with its lease sha, and you run it in your own session on my yes. An OpenCode worker's permission request is answered through its server once I decide.
