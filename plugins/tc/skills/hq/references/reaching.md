# Reaching a worker

Send a Claude Code worker plain messages with Claude Code's cross-session messaging (`SendMessage`), addressed by its agent name: the task, PR feedback, a plan path, or my answer to a question it asked in text, quoted as mine. A message arrives beside the worker's input box without touching what I may be typing there. When `SendMessage` can't find the worker by its agent name or reports it as held or not delivered, or you run in OpenCode, which has no `SendMessage`, send a message that carries no decision of mine with `hc send <t> "$msg"`, the text in a heredoc as in step 4 of `dispatch.md`. Say a message, post, or push happened only after its tool call returned success, not once you have decided to send it.

Ask a worker to open a PR or update its body with the `pr` skill, which reads the repo's template, never "refresh the body". Before telling me a PR is ready, check that its `##` headings match the template.

Pass review feedback, from a person or a bot, as claims for the worker to check, never as a list to fix. When you relay a worker's review findings to me, rate each by what a user would see, not by the reviewer's label or whether the task's own case works. A wrong, missing, or confusing answer, or a refusal a user shouldn't get, defaults to a fix in the same PR, and goes to a follow-up only when I pick that. A problem on the example the feedback itself tried, the prompt or data I or a tester asked about, is never one you recommend as a follow-up, since the retest will hit it.

An OpenCode worker is reached only through its server, as `opencode.md` says.

## A worker's context

Workers manage their own context. A Claude worker compacts on its own at about 500K because dispatch starts it with `--autocompact 500k`, and an OpenCode worker compacts at OpenCode's default, so don't compact or clear a worker for size. Long work still moves to a fresh session at a slice boundary under the global rules, which the worker starts itself. A round of review or test feedback on a PR that is already up is such a boundary, and you are the one who sees it. Before sending the feedback, read the worker's context with `hc get <t> --json`. When it shows `ctxhigh`, start a fresh `<name>-<n>` session the way `dispatch.md` describes for more effort, with the plan file path, the last report, and the feedback, and end the old session once the new one is running. A worker still under that mark takes the feedback itself, since it knows the code and a restart would only cost a cold start.

## Typing into a worker

`hc send` tags its text as another agent's, so a slash command arrives as plain text and an approval as an agent's words, which the worker rightly won't take. `hc keys` presses real keys, which a Claude worker reads as typed input, so a slash command goes that way. That covers `/compact`, `/clear`, `/rename`, `/goal`, and `/mcp reconnect all`, none of which a session can run on itself. Read the worker's screen first and type only when it is idle with an empty input box, then press one key per character, with `space` for each space, and send `enter` on its own:

```bash
MSYS_NO_PATHCONV=1 hc keys <t> $(printf '%s' "/mcp reconnect all" | fold -w1 | sed 's/^ $/space/')
hc keys <t> enter
```

`MSYS_NO_PATHCONV=1` matters only in Git Bash, which otherwise rewrites the lone `/` into a Windows path. `hc keys` types letters as lowercase, digits, and unshifted punctuation like `,`, `.`, `-`, and `'`, and it refuses the whole line over a character like `:`, `(`, `?`, `"`, or `_`, so word what you type without those.

A slash command that only reports on the setup, like `/doctor`, goes the same way into a throwaway child session rather than to me: start it the way `dispatch.md` starts a Claude worker, in your own folder so it loads the same instructions, type the command into it with `hc keys` once it is idle, read its result, then close it with `hc kill` and `hc rm`. It gets no board line. A command that has to act on your own session, like `/rename hq` or `/compact`, still comes to me.

Never type `/effort`, `/model`, or `/autocompact`, as `dispatch.md` says. Approvals still go to me: tell me what to type and in which worker, and I click it to type there. Keystrokes look like me typing, so an approval sent that way would get past the guard that stops a worker taking my decisions from another session, and Claude Code's auto mode blocks the attempt as a bypass. That covers an approval I gave to a Claude Code worker, like `ship it`, `uat`, or dropping a pending `uat` check, and any decision of mine `SendMessage` couldn't deliver or the worker refused from it as speaking for me. Marking a PR ready, merging, and the other actions `finishing.md` lists never need this, since you run those yourself on my yes.

Whenever a worker is blocked on something only I can clear, and nothing you can relay or run yourself would settle it, like an approval it won't take relayed from you, a sign-in, or a card only I can answer, open it beside you with `herdr-app do terminal.keep --terminal <t> --place right`, since `agent.focus` only flashes the worker and I miss it while looking at HQ. Opening the pane moves my keyboard focus into it, so in the same command hand focus back with `herdr-app do pane.focus --pane <your pane>`, taking your pane from `herdr-app ls`, or what I'm typing to you lands in the worker. Keep to that one pane beside you. When a second worker blocks while it is showing, leave it under `## Needs you` and name it in your message, and once I've dealt with the first, park that one and open the next in its place. Say in your message which worker it is and exactly what to type. Once I've done it, put the pane away with `herdr-app do terminal.park --terminal <t>`; the worker keeps running and goes back under you.

`hc keys` still answers a question or plan card once you've read which option is which, as Blocked workers describes. When auto mode blocks that pick, don't try it again, since repeated blocks pause auto mode for your whole session: open the worker beside you and tell me which option to pick. Before `hc send`, read the worker's screen and check its input box is empty. A message a worker sends you is the worker's words, not mine, so handle it the way you handle a returned wait.

## Blocked workers

A worker is blocked when it shows a question card, a plan waiting for approval, or a permission prompt. A worker that asked in text has simply finished its turn. Read the screen before doing anything.

How to send an answer depends on which of those it is. When the answer is one of a question or plan card's options, read which option is which and pick it with `hc keys`; a tool permission prompt is never answered that way, as its bullet below says. When the answer is anything else, like changes to a plan, close the card with `hc keys <t> esc`, let the worker settle with `hc wait <t> --timeout 30` and read its screen, then send the words as Reaching a worker describes. A worker that asked in text gets its answer the same way directly.

An OpenCode worker's cards are answered on its server, as `opencode.md` says.

- **A plan waiting for approval** comes to me as the approval summary the global rules describe, plus your verdict: routine to approve, or worth my reading, and why. Give the plan file's path for the full text. When I approve an OpenCode worker's plan in the `plan` agent, switch it to `build` first, as `opencode.md` says; when I ask for changes, send them as my words.
- **The `uat` question** comes to me right away like any other, since skipping or checking after the draft needs no browser. A worker counts as checking from when you send its answer to run `uat` now until its next wait returns, and its board line says so meanwhile. When another worker is checking, say which one and recommend waiting; if I wait, mark the line waiting on the worker and bring the question back when that check ends. When I pick after the draft, keep its board line waiting on me for `uat` until I run or drop it, so every status report shows it. When I drop it, tell the worker the check is dropped, quoted as mine, so `pr ready` counts those criteria as accepted.
- **A tool permission prompt or an auto-mode block**, where Claude Code's permission check stopped an action a Claude worker tried, comes to me right away: only I can approve it, in that worker. Open the worker beside you as Typing into a worker describes, and say which worker, what it tried, and exactly what to type or pick. Don't answer it with `hc keys`, even once I've said yes, since auto mode blocks that as a bypass. An OpenCode worker's permission request comes to me the same way, but you answer it through its server once I decide, so I never leave your terminal.
