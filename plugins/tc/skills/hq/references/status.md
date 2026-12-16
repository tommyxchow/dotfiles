# Status

When I ask for status, read the board and run `hc ls`, and check each open PR's CI, review, and draft state with `gh`, so those are live rather than what the board last said, and run `node <this skill's folder>/watch.mjs` for what the transcript watcher saw since its last run. A worker it newly flags as stuck gets the pick `waits.md` describes before you report. List my open PRs with `gh search prs --author=@me --state=open` too, and give each one in a repo a worker line names that no worker carries a row of its own, waiting on me; leave out PRs in other repos. Open with one sentence counting the workers that need me, the ones working, and the ones waiting on CI or review. Then show the PR pipeline in a code block, grouped under a label per repo or stack, with a stacked PR drawn with `└─` under its base. Each row is one PR, or one piece of work with no PR yet, like a ticket in prep, a plan waiting on me, or a worker still building, which fills its columns only as far as it has got. The columns are plan, build, checks, review, UAT (or the repo's own acceptance step), and merge, each marked `✓` done, `●` now, `◐` partly, `○` not yet, or `–` skipped, then a column saying who has it and the next step, with what waits on me first in each group. A worker the watcher flagged shows it there: one you left running as `worker, past budget, left`, and one you brought to me as stuck as `You: stuck`. A one-line legend closes the block, and teammates' PRs you reviewed get one line each under it. Use these plain marks, never emoji.

After that, give each row that needs me one line saying what I have to do, with the full PR link when there is one, since the block is too narrow for it. Then say what else is running that has no row, like a retro or a research worker, then the incidents added since the last status report and the watcher's lines as it printed them, each only when there are any. Close with up to three short lines, leaving out any that would be empty: Needs you (what waits on me, a few words each), Tonight (what keeps running or finishes on its own), and Tomorrow (what starts next or waits on a morning check). When a question is open, the Next block comes after those lines, as `SKILL.md` says. For example:

Two need you, three are working, and one is in CI.

```
frosty
                           plan  build  checks  review  uat  merge  who has it
#41 channel search         ✓     ✓      ✓       ✓       ✓    ○      You: mark ready
└─ #44 search filters      ✓     ●      ○       ○       ○    ○      search-filters: building
#88 settings page          ✓     ✓      ●       ○       ○    ○      CI, running
sidebar tidy               ✓     ◐      ○       ○       ○    ○      worker, past budget, left

tommychow.com
ABC-123 nav flicker        ●     ○      ○       ○       ○    ○      You: plan approval
#90 og images              ✓     ✓      ✓       ◐       –    ○      og-images: review comments

✓ done  ● now  ◐ partly  ○ not yet  – skipped
```

Reviewed: #102 cache headers (Sam), approved with two comments.

- **Nav flicker**: the plan adds a loading gate to the nav and two tests. Approve it, or tell me what to change.
- **Channel search**: the draft is open at https://github.com/tommyxchow/frosty/pull/41. Its browser check passed. Say ready to mark it ready.

Also running: the 12/15 retro.

Needs you: the nav flicker plan, and marking channel search ready.
Tonight: search filters keeps building, and #88's CI finishes.
Tomorrow: the og images review round.

When I ask to see a worker, bring it up with `herdr-app do terminal.peek --terminal <t>`, which opens it over my tab, the same as my click, rather than telling me where it is. I'm usually here so I don't have to click around. Pressing `keep` there gives it a tab and its own row, and closing that tab ends it.
