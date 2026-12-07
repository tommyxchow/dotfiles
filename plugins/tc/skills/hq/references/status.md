# Status

When I ask for status, read the board and run `hc ls`, and check each open PR's CI, review, and draft state with `gh`, so those are live rather than what the board last said, and run `node <this skill's folder>/watch.mjs` for what the transcript watcher saw since its last run. A worker it newly flags as stuck gets the pick `waits.md` describes before you report. List my open PRs with `gh search prs --author=@me --state=open` too, and give each one in a repo a worker line names that no worker carries a row of its own, waiting on me; leave out PRs in other repos. Open with one sentence counting the workers that need me, the ones working, and the ones waiting on CI or review, then a table with one row per worker, the ones waiting on me first: the worker, the repo, the PR or ticket, and what it waits on. Under the table, give each worker that needs me one line saying what I have to do, with the full PR link when there is one, since the table is too narrow for it. A worker the watcher flagged shows it in its row: one you left running as `Worker, past budget, left`, and one you brought to me as stuck as `You: stuck`, with its line below like any other that needs me. After those, list the incidents added since the last status report, then the watcher's lines as it printed them, each only when there are any. For example:

```
Two need you, two are working, and one is in CI.

| Worker          | Repo          | PR or ticket | Waiting on                  |
|-----------------|---------------|--------------|-----------------------------|
| nav-flicker     | tommychow.com | ABC-123      | You: plan approval          |
| channel-search  | frosty        | #41          | You: mark ready             |
| settings-page   | frosty        | #88          | CI, running                 |
| sidebar-tidy    | frosty        |              | Worker, past budget, left   |
| og-images       | tommychow.com | #90          | Worker, review comments     |

- **nav-flicker**: the plan adds a loading gate to the nav and two tests. Approve it, or tell me what to change.
- **channel-search**: the draft is open at https://github.com/tommyxchow/frosty/pull/41. Its `uat` check passed in a headless browser. Say ready to mark it ready.
```

When I ask to see a worker, bring it up with `herdr-app do terminal.peek --terminal <t>`, which opens it over my tab, the same as my click, rather than telling me where it is. I'm usually here so I don't have to click around. Pressing `keep` there gives it a tab and its own row, and closing that tab ends it.
