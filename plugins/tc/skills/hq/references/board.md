# The board

Keep a board at `~/.local/state/hq/board.md`, with one line per worker under `## Workers`, one repo's together. A fresh HQ has to be able to pick up from it and `hc ls` alone. It holds only what `hc` doesn't know: the agent name, the repo, the task in a few words with its ticket or PR link, its model and effort, an OpenCode worker's session id, whether you picked it up rather than started it, and who the task waits on, as the line's last ` · <who>`: me, worker, CI, a reviewer by name, or nobody, which `finished-workers.sh` reads to pause a worker. A line that ends in me shows its session as Needs you in my sidebar, so say what I do right before it, as `for you: try it on your phone`, or name the question, as `waits on 201`. Live state comes from `hc ls`.

```
- nav-flicker: tommychow.com, fix the nav flicker on sign-in (ABC-123), opus high. For you: approve the plan · me
- channel-search: frosty, add search to the followed channels list, opus medium · worker
```

Key each line by agent name. A worker you start takes its agent name as its `hc` name, so `hc` commands take the name. A session you pick up carries a `tc.agent=<name>` label instead, so use its address, like `t7`, and find it with `hc ls --label <key>=<value> --json`, since plain `hc ls` leaves labels out. Labels outlive Claude, so count one only on a terminal whose `status` isn't null.

When a worker's state changes, rewrite its line rather than appending, in the same turn as the action it records. A push that is ready but held says what it waits for, like `push held for the 2:30pm picks`, or gets a Reminders line once no worker owns it, since a hold kept only in conversation is forgotten. Keep a line under about 250 characters, with no history, test counts, or SHAs unless the next step waits on one. For a task with a plan, point at the plan rather than copying its decisions, but copy its steps for after the merge, which you run once the worker is gone.

The other sections:

- **`## Needs you`**, above the workers, lists only the decisions open with me, each with its question number and the doc that holds its options, if it's in one, as a choice between looks always is, with its picture right above the choices there: the Inbox shows that one under the question and opens it big; delete one once I answer. Its words say what the task is, not only its name, since I've often forgotten by the time I read it. Write each like `- **7.** nav-flicker: keep the nav still while you scroll? a (pick) keep it still, since it stops the flicker; drops the shrinking logo / b leave it, as today. See ~/docs/nav-flicker/plan.md`, since my sidebar's Inbox reads it: a choice runs to its first comma, and the rest shows under it as its reason. One written elsewhere on the board, or in another shape, doesn't show there. Under it, keep one line with the last question number used in this session, like `Last question this session: 7`, so a compaction can't reuse a cleared one.
- **`## Parked`**, while I've set a focus, holds results and questions outside it. Bring me that list once a day, or when I ask.
- **`## Reminders`** holds each reminder or recurring job you scheduled, with its time and what it does, since a fresh HQ starts with none. Schedule one that has a date or time in the same turn you write it, and end its line with the job's id, like ` · cron 3f2a`, since a line with no job never fires and nothing else shows which have one.

What went live, what I picked, and what went wrong aren't board lines: the activity log keeps those, and `activity <date>` prints a day of it. Closes, pushes, and answers I send from Docs or the sidebar log themselves, so once you've told me something is live, delete its line. An answer I type here by its number, like `7a`, logs itself too. When I answer a numbered question in other words, mark it before you touch its doc or line, with `activity answer 7a`, or `activity answer 7 --note "<my words>"` when I sent it back with no pick. Log anything else I decide in this chat yourself: `activity add decided "<one plain sentence>" --more "<what it beat, and why>" --by <the worker it's for>`.

**Write the day in a few words for the top of Activity**, after a batch lands on a day with five or more changes, and once more at the day's end: `activity summary "<what's different now>" --next "<what's coming>" --you "<what needs me>"`, each one line in words I'd use, about what I'd notice and not how it was built. The last one stands, and a past day keeps only its first line.

When I ask for something you can't finish this turn, like a follow-up or a check, write it on the board before you reply, since a compaction can drop an ask kept only in conversation. The board holds state, not rules: a rule I give that no file holds yet gets one line at the top until it is saved to one.

What I asked for also goes on Home, under "Your requests", since I forget. Write each ask down the turn I make it, with `activity ask "<my ask in plain words>" working --by <worker>`, which prints its number, and change it as it moves, like `activity ask 12 live "<what came of it, in a sentence>" --link <picture or doc>`. It stands at `next`, `working`, `needs-you`, `live`, `done`, `answered` or `not-doing`, and `needs-you`, `answered` and `not-doing` take the words that say what I do, the answer, or why not. One that needs me also carries what I press there: `--link <the doc, picture or page>`, `--copy "<the words to paste>"`, never "it's on your clipboard", or `--by <the session to go to>`. One that waits on a question takes `--question 41`, so my answer settles the ask too. I can let one go on Home myself: `activity ask` lists those of today, and you drop that work too unless I say otherwise. `--words "<better words>"` rewords one, `--replaces 12` on a new ask takes the older one off, and `activity ask` lists them all with their numbers. Leave out what you answer in the same turn.

## What has waited

Your first message to me in a day, or the recap when I was away, also lists once, in a line each, what has waited on me for over a day: work I was asked for, something to run, or an offer you made. Look through every section, Parked and Reminders too, and any notes file the board keeps later or offered things in, since one of these was mentioned two days running and then forgotten. Open numbered questions are already in the Next block. So that you can tell, a line that waits on me says since when, before its last ` · me`, like `· since 12/22 · me`, an offer gets its line the turn you make it, and `Waits listed 12/24` at the board's top keeps a fresh HQ from listing them again. When your session began on an earlier day, the same message says a fresh `/hq` is due.

When I say "upstream", that same reply brings every upstream reminder on the board and in those notes, whatever else it answers.

## Rewriting it

When you rewrite the whole of it, put any open PR of mine that `pickup.sh` lists with no board line under Needs you.
