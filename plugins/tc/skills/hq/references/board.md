# The board

Keep a board at `~/.local/state/hq/board.md`, one line per worker. It holds only what `hc` doesn't know: the agent name, the repo, the task in a few words with its ticket or PR link, its model and effort, an OpenCode worker's session id, whether you picked it up rather than started it, and who the task waits on, as the line's last ` · <who>`: me, worker, CI, a reviewer by name, or nobody, which `finished-workers.sh` reads to pause a worker. Live state, like working or blocked, comes from `hc ls`, so don't copy it onto the board.

Key each line by agent name. A worker you start takes its agent name as its `hc` name, so `hc` commands take the name. A session you pick up gets a `tc.agent=<name>` label instead, and you use its address, like `t7`. Plain `hc ls` leaves labels out, so find one with `hc ls --label <key>=<value> --json` or read it with `hc get <t> --json`. Labels outlive Claude, so count one only on a terminal whose `status` isn't null. Create the file on the first dispatch.

```
- nav-flicker: tommychow.com, fix the nav flicker on sign-in (ABC-123), high. Plan approval · me
- channel-search: frosty, add search to the followed channels list · worker
```

When a worker's state changes, rewrite its line rather than appending. When I decide something, rewrite the board or plan line that holds the earlier version in that same turn, not only your reply or the worker's brief. Keep lines under about 250 characters, with no history, test counts, or SHAs unless the next step waits on one. Above the workers, keep a short `## Needs you` list of only the decisions open with me, and delete each one once I answer. Below them, keep a `## Reminders` list of each reminder or recurring job you scheduled, with its time and what it does, since a fresh HQ starts with none. Last, keep a `## Incidents` list, one dated line per problem that cost real time or quota or came up twice, like a flaky-test rerun or a run lost to a dropped connection: what happened, what it cost, and where it's tracked. Add to it from workers' closes and from what you see yourself. It is the one part of the board that keeps history, so a second occurrence reads as a repeat, and a repeat goes under Needs you as an issue you propose rather than file. When I ask for something you can't finish this turn, like a follow-up, a check, a reminder, or a parked pick, write it under Needs you, Reminders, or the worker's line before you reply, since a compaction can drop an ask that lives only in the conversation. Under that list, keep one line with the highest question number used today, like `Last question today: 7`, since `next-block.md` never reuses a number cleared the same day and an answered question's line is deleted.

Read the file again before every status report and whenever you resume after a long gap or a compaction, instead of trusting your memory of the conversation. A fresh HQ session should be able to pick up from the board and `hc ls` alone.

While I've set a focus, keep a `## Parked` list under Needs you: a line for each result or question outside the focus, which `SKILL.md` holds back from me, and the date you last brought me the list.

The board holds state, not rules, so drop any section that repeats an instruction file. A rule I give that no file holds yet gets one line at the top of the board until it is saved to one.

For a task with a plan, point its line at the plan's Decisions table rather than copying the decisions. Copy the plan's steps for after the merge onto the line, though, since you run those after the worker is gone.

Whenever you rewrite the whole board, list my open PRs with `gh search prs --author=@me --state=open --json url,title`, and put each one in a repo a worker line named before the rewrite that no line carries under Needs you, so a rewrite can't drop one a worker opened. An open PR of mine in any other repo isn't yours to raise unless I bring it up.

Make each board edit in the same turn as the action it records, never in a turn of its own, since every turn re-reads your whole context.
