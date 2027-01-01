# Status

**When I'm on my phone**, run `node <this skill's folder>/phone-status.mjs` and paste what it prints, as it is: what needs me, each agent here and in the cloud, and what's next.

When I ask for status, say in a line what you know, then check it live: read the board, run `hc ls`, and look up each open PR's CI, review, and draft state with `gh`. Run `inbox-check.sh` too, and settle each line it prints before the full status, and `node <this skill's folder>/own-sessions.mjs list` for the sessions I started myself. List my open PRs with `gh search prs --author=@me --state=open` too, and give each one in a repo a worker line names that no worker carries a row of its own, waiting on me.

Open with the one thing that matters most right now. Then show the PR pipeline in a code block, grouped under a label per repo or stack, with a stacked PR drawn with `└─` under its base:

```
frosty
                       Plan  Build  Review  UAT  Shipped  who has it
#41 channel search     ✓     ✓      ✓       ✓    ●        You: mark ready, CI passed
└─ #44 search filters  –     ●      ○       ○    ○        search-filters: building

✓ done  ● now  ✗ failed  ○ not yet  – skipped
```

The five steps are the sidebar's own. CI isn't one of them: work has shipped once it's pushed and live, and what CI came to goes in the last column when it ran, like "CI running", "CI failed on Windows", or "GitHub had no Mac for CI". A pull request that can't go in until CI passes is at Shipped with "waiting on GitHub". A step you can't show happened is `–`, never `✓`: a small change with no plan file, or a push nobody reviewed. When you know a step the sidebar can't see, like a review that ran before the push or a try by hand, set it on the worker, with the ones behind it first: `hc label <t> tc.step=plan,build,review,uat`.

Each row is one PR, or one piece of work with no PR yet, like a ticket in prep or a plan waiting on me, which fills its columns only as far as it has got. The last column says who has it and the next step, with what waits on me first in each group. Use these plain marks, never emoji. Teammates' PRs you reviewed get one line each under the block.

After it, give each row that needs me one line saying what I have to do, with the full PR link, since the block is too narrow for it. Then say what else is running that has no row, like a research worker. End as Messages to me in `SKILL.md` says.

When I ask to see a worker, open it beside you with `side.mjs show <t>` (`reaching.md`), rather than telling me where it is.

## What you see

Each row was tried on 12/25/2026, another computer with a made-up one. "The wait" is `hq-wait.sh`, and while none runs you hear nothing: one I start then is named as your next turn ends.

| What | Through | How fast you hear | What you can't see |
|---|---|---|---|
| **Your workers** | The wait | At once | |
| **Sessions I started here**: Claude Code anywhere, other agents in Herdr | The wait, from `own-sessions.mjs` | An error in 2 min, a prompt in 4, a finish in 12 | What any of them said, a crash, what one of them started, a turn under a minute, and what finished before you first looked. One that left something running, like a server, reads as working. Outside Herdr, an error reads as finished, and only Claude Code shows, once its folder is trusted |
| **Sessions on another computer** | The same, once `hc machine add` connects it | The same | The same, and anything outside its Herdr. `hc machine ls` says which are connected, and there may be none |
| **My Claude sessions on one that isn't connected** | `ListAgents`, where Remote Control is on | When you call it | Anything but the name and whether it's online |
| **The cloud** | `ListAgents`, which the wait asks for | 20 min | What one said, until `list_events` |
| **GitHub**: red checks, loose branches | The wait, from `inbox-check.sh loose` | An hour | Repos that aren't mine, but for my open PRs in a status |
| **Requests on Home**, and closes nobody read | The same | An hour, once they're an hour old | |
| **My answers** in Docs, the sidebar, or a worker | The wait | Seconds | |
| **The board against the docs** | `inbox-check.sh`, as a wait starts | About every two hours | |
| **Herdr's panels, and slow steps** | The wait | 2 min, and 10 min | |
| **Linux on this PC** | Nothing, until it's connected like another computer | | Every session in it |
