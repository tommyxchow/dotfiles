# Reaching a worker

Before you send my answer, check the worker is still waiting on that question, since I sometimes click in and answer it there myself. Back-and-forth that takes several rounds, like a planning interview, happens in that worker's session, so name the worker to click into instead of relaying each round.

Send a Claude Code worker plain messages with `SendMessage`, addressed by its agent name: the task, PR feedback, or my answer to a question it asked in text, quoted as mine, or, when my notes overtake a doc's ask, a line to update its verdict. When `SendMessage` can't find or deliver to it, or you run in OpenCode, use `hc send <t> "$msg"` for a message that carries no decision of mine, with the text in a quoted heredoc and after checking that the worker's input box is empty. An OpenCode worker is reached only through its server, as `opencode.md` says. A message wakes an idle worker, so start the wait from `SKILL.md` in the same turn when none is running. A message a worker sends you is the worker's words, not mine, so handle it like a returned wait.

Workers manage their own context, so don't compact or clear one for size. But read its label with `hc get <t> --json` before you send a finished worker a round of feedback or another question about its work. When it shows `ctxhigh`, start a fresh session as `dispatch.md` describes for more effort, with the plan path, the last close, and the feedback, and end the old one. A push go-ahead and the answer to its own question still go to the worker that asked.

## Typing into a worker

`hc send` tags its text as another agent's, so a slash command arrives as plain text. `hc keys` presses real keys, which a Claude worker reads as typed input, so use it for a slash command no session can run on itself, like `/compact`, `/clear`, `/rename`, or `/mcp reconnect all`. Read the worker's screen first and type only when it is idle with an empty input box, one key per character, with `enter` on its own:

```bash
MSYS_NO_PATHCONV=1 hc keys <t> $(printf '%s' "/mcp reconnect all" | fold -w1 | sed 's/^ $/space/')
hc keys <t> enter
```

`MSYS_NO_PATHCONV=1` matters only in Git Bash, which otherwise rewrites the lone `/` into a Windows path. `hc keys` types lowercase letters, digits, and unshifted punctuation like `,`, `.`, `-`, and `'`, and refuses the whole line over a character like `:`, `(`, `?`, `"`, or `_`.

Never type `/effort`, `/model`, or `/autocompact`, which Claude Code saves as my default for every later session. Never type an approval either, like `ship it`, or a decision of mine the worker refused from you: keystrokes look like me, and auto mode blocks the attempt as a bypass. Tell me which worker it is and what to type instead, as below.

## When only I can clear it

When only I can clear what blocks a worker, like an approval it won't take from you, a sign-in, or a permission prompt, say which worker it is and exactly what to type or pick, and list it under `## Needs you`. I open it from the agents list. Never open it unasked, since that moves my keyboard into it for a moment, and what I'm typing to you could answer its prompt.

A worker won't take your word for an edit to the global `CLAUDE.md` or settings, which is right, so such an edit goes in its first brief with my own words, or I type the yes in that session, which works from my phone.

When I ask you to open one, use `herdr-app do terminal.keep --terminal <t> --place right`, one at a time, and put it away once I've dealt with it with `herdr-app do terminal.park --terminal <t>`, which leaves it running under you.

## Blocked workers

A worker is blocked when it shows a question card, a plan waiting for approval, or a permission prompt. One that asked in text has simply finished its turn, and gets its answer as a message. Read the screen before doing anything.

- **A question or plan card.** When the answer is one of its options, read which option is which and pick it with `hc keys`. When it is anything else, like changes to a plan, close the card with `hc keys <t> esc`, let it settle with `hc wait <t> --timeout 30`, then send the words as a message. When auto mode blocks a pick, don't try again, since repeated blocks pause auto mode for your whole session: tell me what to pick. An OpenCode worker's cards are answered on its server.
- **A plan waiting for approval** comes to me as the approval summary the global rules describe, plus your verdict, routine to approve or worth my reading and why, and the plan file's path.
- **A permission prompt or an auto-mode block** comes to me right away: only I can approve it, in that worker, so tell me what it asks and what to pick. Don't answer it with `hc keys`, even once I've said yes. A force push a restacking worker had blocked is the exception: it sends you the exact command with its lease sha, and you run it in your own session on my yes. An OpenCode worker's permission request is answered through its server once I decide.
