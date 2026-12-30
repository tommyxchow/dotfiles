# Writing a plan

Read this before writing a plan, building from one, or starting `ship it`, as the global instructions say. The global file keeps when to plan, the ask list, the rule on tickets, and when a plan waits for my approval. This file holds the rest of what a plan carries and how it is kept.

## What a plan carries

- **A numbered acceptance checklist, at its end.** It covers the requested outcome, the relevant edge cases, the invariants the change must keep, the check each one maps to, and what is out of scope.
- **Work that outlives a screen or request.** Name who stops each timer, subscription or pending operation, and what happens if the result arrives late. Check leaving during a retry and returning before the old reply arrives.
- **Independent failures.** Say what stays useful when one source fails. A missing badge service can leave chat readable. A failed permission check must still deny access. Make the failure visible where someone can act on it.
- **Sustained load.** When work can pile up, check a slow consumer and a long outage. Say what bounds memory, queues and retries, and what happens at the limit. Coalescing redraws is fine; silently dropping a send isn't.
- **The code it builds on**, and where new code goes, so reuse and placement are settled before the first edit. It also names any new dependency the build is likely to need, so the build doesn't stop for one.
- **The project's goals it serves**, from the goals section of its product doc or AGENTS.md, with the evidence that it helps. When a project has none, draft them for me to correct, as `instruction-files.md` says.
- **The ticket's criteria, matched.** When a ticket names acceptance criteria, the plan marks each one matches or differs, with what it will build, and asks about every differs row at plan time with a pick, since a criterion someone else wrote is their decision, and a "to confirm" note inside a plan never reaches them.
- **A third copy of a pattern, or a second path** doing a job an existing one already does, with your pick.
- **A Decisions table on a feature plan**, listing each decision, its source (who decided and when), what lost, and its status. The check before the browser check or `pr ready` confirms each row is built and still sourced.
- **Its attack surface, when the change has one.** For each of these it touches, the plan says what guards it and which test proves that: a record someone reads or changes by id (the server checks this user may, not only that the id exists or the button is hidden), outside input, raw queries, HTML a user wrote, signed URLs (each good for one object), a model's write tools, and secrets or personal data that could reach the client or the logs. Left out of the plan, a gap here is found at review, after it is built.
- **What a builder needs when work moves.** Planning and building stay in one session by default. When work does move, the plan carries everything the next session needs, and the builder owns the implementation details.
- **Its stop conditions**: the code no longer matches the plan, three attempts on one blocker have failed, or the fix needs a file the plan put out of scope. On any of those, the builder stops and reports instead of improvising.

## Where it lives

**Each task has one folder, `~/docs/<task>/`, in every harness**, so I can look back months later. `<task>` is the ticket id, like `ABC-123`, or else the branch's short phrase, like `nav-flicker`. On `main`, use two or three words. Look in `~/docs` first: a new ask on the same subject goes in the doc it already has, and a new subject whose name is taken adds a word. Retros go in `retro`, and an `hq` session's picks doc in `picks`.

The task's one doc is `plan.md` there, even when you skip plan mode or a ticket needs no plan. Its shape is in `~/.claude/references/docs.md`, and what a plan carries goes in main sections named for this task: what gets built and why, how we'll know it works (the checklist), and what is out of scope. Pictures go in the same folder, doc or not, and a doc links them by file name. Docs reads one folder deep, so keep docs out of subfolders. When plan mode can write only to its own folder, move the plan to the task's folder once I approve it, as the first step of the build. Name its path in the close so a resumed session still has it.

## While the work runs

- **When a case the plan missed turns up**, treat it the way the approved plan would have. Build it when a criterion can't hold without it, or when it's cheap and clearly wanted. Otherwise add it to the checklist as a follow-up and keep going. Ask only when it is on the ask list, batched with the other open ones at the slice boundary. Either way, the case goes in the checklist and in the close or the PR body's decisions section, so I can veto it at PR review.
- **Where a lasting decision goes.** When a plan, a mid-build change, or a review miss settles something later work should follow, the plan or the close says where it goes, by the first of these that fits. A decision record, in a repo that keeps them, when changing our minds in a year would be a big project and the code doesn't show why. A fix with a test, when it's serious but easy to change. One `AGENTS.md` line, when agents would get it wrong again and no lint rule or test can catch it. Otherwise only the PR or commit body. In a shared repo that's a proposal until I pick, and then it lands in the same PR, except a standard, which gets its own.
- **Ask for approval with a summary, not the plan.** When the plan needs me, say in a few sentences the goal, each decision with your pick, anything hard to undo, and how many checklist items there are, with the plan file's path for the rest.
- **Update the checklist when scope changes**, including after UAT feedback, and keep dropped items in it marked as dropped.
- **`ship it` survives a fresh-session split.** The plan records that `ship it` is in progress, so the next session resumes the loop without asking again.

## Preflight

Before the first edit of `ship it` or any planned task, record the starting commit and its CI result (`gh run list --commit <sha>`). A check that was already red isn't this task's to fix, so report it. Read the default CI workflow once, so you know which of its jobs the local check leaves to CI. Then start what the checklist's checks need that stays process-local: the dev server on its own port, an MCP client for a server this task is building, `gh`.
