# Status

When I ask for status, read the board, run `hc ls`, and check each open PR's CI, review, and draft state with `gh`, so those are live rather than what the board last said. Run `inbox-check.sh` from this skill's folder too, and settle each line it prints before you answer, since a choice settled on the board can still be asking in my Inbox. List my open PRs with `gh search prs --author=@me --state=open` too, and give each one in a repo a worker line names that no worker carries a row of its own, waiting on me.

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

When I ask to see a worker, bring it up with `herdr-app do terminal.peek --terminal <t>`, which opens it over my tab, the same as my click, rather than telling me where it is. Pressing `keep` there gives it a tab and its own row, and closing that tab ends it.
