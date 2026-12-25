# Walk a PR

`walk pr <number|url>` writes a reviewer's walkthrough of a PR you didn't write to a note: the risky parts first, in a bounded read, rather than the whole diff in file order. It only reads. It never comments on, approves, or edits the PR. After writing the note, stay in the session for follow-up questions.

## Gather

- Read the PR with `gh pr view <pr> --json number,title,body,url,headRefOid,baseRefName,files,closingIssuesReferences` and its diff with `gh pr diff <pr>`.
- For each existing function the PR modifies, read the whole function at the head commit, not only the hunk, so you can tell what its callers rely on.
- Find the linked ticket in `closingIssuesReferences`, or as a ticket key or link in the body, and read its acceptance criteria. With no linked ticket, skip the ticket coverage section.
- Permalinks point at the head commit: `https://github.com/<owner>/<repo>/blob/<head sha>/<path>#L<start>-L<end>`.

## The note

Write it to `~/.local/state/tldr/walk-<repo>-<number>.md`, replacing an earlier walk of the same PR. Use plain markdown that renders on GitHub and in any editor, with no editor-specific syntax like callouts. Drop a section that has nothing in it. In this order:

1. **Header.** `# Walk: <title> (#<number>)`, the PR link, the short head sha, and one risk line under it, like `Risk: high. It rewrites the session refresh every signed-in request goes through.`
2. **Flow.** A top-down Mermaid `flowchart TD` of the path the change sits on, each box carrying its stop number, like `S2["2. refreshSession"]`.
3. **Screenshots.** Before and after when the PR changes a screen, taken from the PR body or by driving both versions when the session can and the author is the user or a collaborator, since driving it runs their code here. Say so when neither is possible.
4. **What a user meets**, when the PR changes a screen: a short list of where the change shows, how a user gets there, and its key interactions, checked against the ticket. It comes ahead of the code stops because it is what a reviewer asks first.
5. **Ticket coverage.** Each of the ticket's acceptance criteria in its own words, marked covered with the stop that shows it, partly covered, or missing. A criterion the PR body quietly dropped shows up here.
6. **Stops.** Five to eight of them, with about 150 to 250 snippet lines in total, whatever the PR's size. Order them by blast radius: modified existing code first, shared code before code one screen uses, then the new entry point and its contract. Each stop is a `## <n>. <name> · risk: <low|medium|high>` heading, a sentence or two on what changed and what could break, a permalink, and the snippet folded inside `<details>`. Tag a behavior change in shared code that the PR body doesn't mention `[inferred: ask the author?]`. A stop that hand-builds what the design system or an existing dependency already ships, like a chat bubble copying the design system's message component or a hand-rolled stick-to-bottom scroll, says so with the same tag, since the diff alone hides a copy.
7. **Skip list.** What the walk left out, grouped with counts, like `Tests: 4 files, +210` or `Generated types: 2 files`.
8. **What the tests check**, when the PR has tests: what they assert, which stop each covers, and any stop no test reaches.
9. **Comment scratchpad.** Three headings, `Fix now`, `Outside this PR`, and `Skip`, each seeded with the draft comments the walk turned up, for the reader to sort and edit. `Outside this PR` is for the reader to raise or file, not to post to the author, as `review` says for a comment on someone else's PR.

Right before writing the note, run `gh pr view <pr> --json headRefOid` again. When the head moved since Gather, refetch the diff and redo the stops the new commits touch, so the note's sha matches what it describes.

**Since the walk.** A rerun on a PR that already has a note reads only the diff from the note's sha to the new head and adds a dated `## Since <short sha>` section saying which stops changed and how, instead of rewriting the note. Update the header's sha and risk line when they changed.

## Close

In the reply, give the risk line, one line per stop, and the note's path. Then wait for follow-ups: answer them from the diff and the note, and add to the scratchpad when asked.
