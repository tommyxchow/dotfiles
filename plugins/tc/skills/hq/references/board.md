# The board

Keep a board at `~/.local/state/hq/board.md`, with one line per worker under `## Workers`. A fresh HQ has to be able to pick up from it and `hc ls` alone. It holds only what `hc` doesn't know: the agent name, the repo, the task in a few words with its ticket or PR link, its model and effort, an OpenCode worker's session id, whether you picked it up rather than started it, and who the task waits on, as the line's last ` · <who>`: me, worker, CI, a reviewer by name, or nobody, which `finished-workers.sh` reads to pause a worker. Live state, like working or blocked, comes from `hc ls`.

```
- nav-flicker: tommychow.com, fix the nav flicker on sign-in (ABC-123), opus high. Plan approval · me
- channel-search: frosty, add search to the followed channels list, opus medium · worker
```

Key each line by agent name. A worker you start takes its agent name as its `hc` name, so `hc` commands take the name. A session you pick up carries a `tc.agent=<name>` label instead, so use its address, like `t7`, and find it with `hc ls --label <key>=<value> --json`, since plain `hc ls` leaves labels out. Labels outlive Claude, so count one only on a terminal whose `status` isn't null.

When a worker's state changes, rewrite its line rather than appending, in the same turn as the action it records. Keep a line under about 250 characters, with no history, test counts, or SHAs unless the next step waits on one. For a task with a plan, point at the plan rather than copying its decisions, but copy its steps for after the merge, which you run once the worker is gone.

The other sections:

- **`## Needs you`**, above the workers, lists only the decisions open with me, each with its question number; delete one once I answer. Under it, keep one line like `Last question today: 7`, since a number is never reused the same day.
- **`## Parked`**, while I've set a focus, holds results and questions outside it. Bring me that list once a day, or when I ask.
- **`## Reminders`** holds each reminder or recurring job you scheduled, with its time and what it does, since a fresh HQ starts with none.
- **`## Incidents`** keeps one dated line per problem that cost real time or came up twice: what happened, what it cost, and where it's tracked. It is the one section that keeps history, and a repeat goes under Needs you as an issue you propose.

When I ask for something you can't finish this turn, like a follow-up or a check, write it on the board before you reply, since a compaction can drop an ask that lives only in the conversation. The board holds state, not rules: a rule I give that no file holds yet gets one line at the top until it is saved to one.

Read the board again before a status report and after a compaction, instead of trusting your memory. When you rewrite the whole of it, put any open PR of mine that `pickup.sh` lists with no board line under Needs you.
