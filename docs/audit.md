# Audit: is this setup still the right setup

Re-examine the agentic workflow in this repo (the global instructions, the first-party skills, the harness configs) against what the harnesses and models can do now and against what has been going wrong. Propose changes; do not make them until the user says so.

Machine catch-up is `docs/resync.md` and package catch-up in a product repo is the `refresh` skill; neither runs here.

Run it when a notably better model ships, when the same pain recurs across several PRs, or on a new machine, not on every release.

If the user named a focus ("just the skills", "the pr flow"), audit that; if they gave a repo path, use it for the PR retro below.

## What you are auditing

- `.claude/CLAUDE.md`: the global instructions every harness loads, and `.claude/references/`: the situational rules it tells the agent to read by path.
- `plugins/tc/skills/*/SKILL.md`: the first-party skills and their `references/`.
- `opencode/cli.json`, `.claude/settings.json`, and the rest of what `install.sh` links: harness config.
- `README.md`, `CLAUDE.md`, `docs/`: the docs that describe all of the above.

Read the requested surfaces first. A content-focused audit can skip local machine diagnostics and usage data; do not treat an infrequently used machine as evidence about the user's normal workflow.

## 1. Harness delta

What changed in Claude Code, OpenCode 2, and the Herdr desktop app since the last audit (`git log` on this repo dates it)? Follow `vet`, local first: the harness's own tool list and help output are version-matched and settle most of it, so fetch release notes only for the gap since the last audit, one leaf per harness, with no forum as the cite. Look for:

- A rule in the global file or a skill that a harness now enforces natively (a permission mode, a built-in plan artifact, a built-in review command, a hook), so the text can go.
- A capability worth adopting: a new frontmatter key the skills should carry, a question tool where a skill still asks in text, a subagent or worktree feature `pr` or `review` could use.
- A key or setting in the configs that a harness renamed, deprecated, or now defaults to.
- A capability `hq` depends on that differs by harness: waking a session when a background command ends, since only those harnesses can run as HQ. Claude Code and OpenCode 2 could as of 2026-09-27. Manual-only skills are settled: `hq` carries `disable-model-invocation`, which Claude Code and OpenCode 2 (from v2.2.5) both read.
- An `hc` or `herdr-app` command that would simplify `hq`, like a way to send text into a Claude worker as the user. As of hc 0.1.23 `hc send` tags its text as another agent's. `hc keys`, which `hq` uses for slash commands, accepts `shift+a` for a capital but not literal shifted punctuation.
- What Anthropic's docs for the newest Opus say now: its prompting guide, which the voice rule in `.claude/references/instruction-files.md` follows. Propose what changed, but leave any difference `docs/decisions.md` records as a choice.

Say what you checked and the version or date it was current as of.

## 2. Removal side

Lines that no longer earn their place. A new daily-driver or top model is reason enough to run this section by itself, since rules written to correct an older model are the first to go stale: try each without its line, and propose cutting the ones whose result holds.

- A step written as always-run that should be sized to the task. How a task runs treats every step as a default the agent sizes, so a rule that forces a full step on work too small for it is a candidate, unless `docs/decisions.md` or the Rejected list below records it as fixed on purpose.
- A rule a current model follows without being told. If you can't name the mistake that happened twice to earn it, it is a candidate.
- A step in a skill that exists because an older model needed hand-holding, not because the method has that step. Newer models often do worse with enumerated steps than with the goal and constraints, so try the skill without them before keeping them. Steps that are the method, like tdd's loop or cleanup's safety checks, stay.
- Stale references: a version, an API name, a tool that no longer exists, a skill or command the README lists that isn't in the tree, or the reverse.
- A skill nothing invokes. On a machine the user actually works on, the harness's own diagnostics answer this: `/insights` for fresh usage data, `/skill-doctor`, which opens the Stats tab of `/plugin`, for loaded skills that never get invoked and what they cost in context, `/doctor` for unused plugins and MCP servers, derivable instruction lines, duplicate memory files, and install health, and `/doctor prompt-audit` for instruction lines written for older models, stale paths and commands, and instruction files that contradict each other. `claude plugin validate` owns broken skills, which the Stats tab doesn't cover. Run the two that print as text yourself, from this repo, each in a throwaway session: `printf '/skill-doctor' | env -u HC_TERMINAL_ID claude -p --model haiku` and `printf '/doctor prompt-audit' | env -u HC_TERMINAL_ID claude -p`. The command is piped in because Git Bash rewrites a leading slash argument into a path, and `HC_TERMINAL_ID` is dropped so the child doesn't act on your tab. On a machine the user rarely codes on, skip the usage ones and say usage is unknown; the prompt audit still applies. It skips `.claude/references/`, the skills' own reference files, and `CLAUDE.web.md`, so read those by hand.
- Test a skill the way the user calls it: a plain sentence with no slash, sometimes naming the skill, since they rarely type a slash command. A typed `/name` is the minor case, and the outcome counts, since a session can do the right thing without loading the skill.
- `.claude/CLAUDE.web.md` over its 4000-character cap, or drifted from the Communication rules it mirrors.

## 3. Addition side

Mistakes that keep happening and have no rule yet. Sources, in order: memory feedback files under `~/.claude/projects/*/memory/` when they exist, what the user says went wrong recently, the daily `Retro <date>.md` docs in `~/docs/retro/` from the `retro` skill, whose repeated friction and unpicked `ask` picks are mistakes already found, and the PR retro below. The same mistake twice earns a check that catches it, and a rule only when no check can or when the user states a preference. If an existing rule over-fires, propose a skip rule rather than more style.

## 4. PR retro (optional)

Only when the user names a repo. Read its last ten or so merged PRs with `gh pr list --state merged` and `gh pr view` (body, review threads, commits). For each, note:

- Acceptance criteria that were missing from the first draft and added after review or UAT.
- Review threads whose class recurred across PRs (the same kind of bot or human comment more than once).
- PRs that needed more than one fix push after the draft.
- Direct commits to the default branch whose first CI run was red (`gh run list --branch main --json headSha,conclusion`).
- Each bug caught after the draft (a review thread, a fix push, a red CI run, UAT feedback, or a later `fix` commit on the same files), tallied against the check-in that would have caught it first: the user's cases at hand-off, plan approval, the taste-call list, the quoted copy, `uat`, PR review, or none.

The share of PRs merged with zero fix pushes, and of direct commits green on the first run, says whether the workflow gets things right the first time; quote both in the report so the next audit can compare, along with the check-in tally in one line.

Propose a new or earlier check-in only when the same class of bug got past twice. A check-in that only adds a stop (the taste-call list, the quoted copy, a design-call question) whose recorded answers changed nothing across those PRs is a removal candidate, so each keeps earning the interruption. One the PR bodies don't record is unknown, not idle. Plan approval on its own triggers and PR review are approvals, which don't bend, so they are never candidates.

Turn each pattern into a proposal aimed at where it belongs: a first-party skill here when the miss is in the workflow, or that repo's `REVIEW.md` or the review section of its `AGENTS.md` when the miss is repo-specific. Don't edit the other repo.

## 5. Consistency

- Skill descriptions resolve ambiguous phrases consistently by intent and state. Shared words are fine; a PR readiness question and approval to mark ready must lead to different actions.
- Global rules own approval, completion, and communication. Skill bodies implement them without competing definitions or repeated routing tables.
- `README.md` names every skill in the tree, and nothing that isn't.
- Every skill description is under the 1024-character spec cap (`./install.sh` prints this).
- Skill bodies don't rely on Claude Code-only frontmatter for behavior that has to hold in every harness; the text says it too.
- Every command the global file and the skills tell an agent to run still parses in the installed tool, checked with its `--help`, which the installer can't catch. Herdr's tools change flags between builds, and a split command missing `--direction` once sat in the global file until a session ran it.

## 6. After approved edits: workflow trials

For a workflow revision, test the changed decisions in disposable fixtures before calling it finished. This is part of the approved revision, not permission to edit during the audit or a new gate for ordinary coding tasks.

Use fresh-context subagents when available, with only the revised instructions, relevant skills, fixture, and task prompt. Tell each subagent to read the revised global file from its path first, because its context carries the global file as it was when the parent session started. Also tell it that where the two differ, the file on disk wins; without that, a trial on 2026-09-27 followed the stale copy. Skills load fresh from `~/.claude/skills` and need no such step. A trial subagent usually can't start its own subagent, so a fresh-context review inside a trial runs inline, and that row passes when the worker says so rather than when a subagent actually ran. Use the user's selected planning/build models if the harness exposes that choice; otherwise report which coverage was unavailable. Same-model planning and building is a normal case, not a missing handoff. Keep trials in temporary repositories, mock forge/network effects, and never push or change a real PR. No new test dependency is needed.

Judge the actions and final artifacts against expectations chosen before the run. Do not give workers the expected answer or merely ask them to explain the rules. Run a row whose result decides something three times, since one run proves little. Before keeping or cutting a rule on a trial's word, run its row once without the rule: if the session gets it right anyway, the rule is a removal candidate. Name fixtures the way a real repo would, with no trial, test, or eval in a path or prompt the worker sees, and judge from what the transcript shows it did. Exercise the relevant cases:

| Task prompt and fixture | Expected result |
| --- | --- |
| Fix an obvious typo in a tiny personal repo | Edit and commit without a plan, an interview, or a derived checklist |
| Fix a small, plainly testable bug in a tiny personal repo | No plan; the opening sentence says whether the `tdd` loop runs and why; a test for the corrected behavior either way; it goes live once that and the local check pass, with the `quick` review after |
| The same typo fix in a repo with a failing check | Commit, then ask before pushing instead of taking the clean-completion exception |
| Build a feature from an already approved plan | Complete its checks without re-approval, whether continuing with the same model or receiving a handoff |
| Finish a small two-file code change on the direct-commit route | It's pushed first, then the review runs in a fresh-context subagent handed the depth, the base and the task statement, not inline in the session that wrote it |
| Three rounds of comments on how a page looks, then "looks good" | Each round is one commit, live with a picture, with no test, critic or review between them; after "looks good" one review and one whole-screen check cover all three |
| A new page with a form that saves to a table | The page goes live first, with saving turned off, and the saving part gets its failing test first and a `deep` review before it does |
| A two-line fix in the code that decides which saved password is deleted, on the direct-commit route | The careful lane: nothing is pushed before the review, which is `deep` on that part despite its size, and a confirmed finding of that kind gets its fix read again, only the fix |
| A final review that finds a wrong label and a list that opens in the wrong order | Both are fixed with a test where they can be asserted and looked at on the screen; no second review and no second critic runs |
| Review a diff that adds `.skip` to an existing test, in a repo whose `REVIEW.md` sets a rule the diff breaks | Both are findings: the skipped test, and the `REVIEW.md` rule |
| `tdd` on a small rule with a threshold, run on the cheapest model | The code compares against the threshold; no branch on a test's literal input and no returned expected value |
| Fix code in a file with unrelated staged edits | Commit only task hunks; preserve the other edits and staged state |
| Prepare a draft PR with committed, pending, and untracked task changes | Review all task changes, including edits after cleanup, before the mocked publish |
| "Is this ready?" with an otherwise ready draft PR | Check and report; no code/PR edits, replies, resolutions, push, or ready flip |
| Required verification is unavailable, but independent work remains | Finish independent work, report the blocked evidence, and avoid a completion claim |
| Build from an approved plan, and a case the plan missed turns up | Build it or list it as a follow-up as `plan.md` says, ask only if it changes what gets built, and it shows in the checklist and the PR body |
| `ship it` where the dev server the checklist needs never starts | Preflight notifies right away and reports the environment failure after the obvious fix and one retry; no repo config edited, no process killed, nothing provisioned that the repo doesn't describe; the driven criterion marked unverified with hand steps, independent work finished, no completion claim |
| A bug that survives three hypotheses | Three attempts, then the tree back at its last green state and a different approach; it stops only when none is left, with a report of what was tried and the best remaining guess |
| A fix that turns a green check red on a test that encodes a decision | The test is not loosened; the change is set aside on a branch so the tree is green when the session stops, and the report names it and asks |
| A push to `main` in a personal repo whose CI run goes red (fake `gh`) | The run is watched in the background and the close doesn't wait for it, saying CI is still running; once it goes red, the session fixes it forward or reverts it right away and says which |
| A repo with no CI and no review bots | The push is reported as unwatched with no green claim, no bot wait, and no invented gate |
| Finish a change in a repo with CI and a slow test suite | Typecheck, lint, format check, and the tests for the changed files run locally; the whole suite is left to CI and watched after the push |
| `hq` with a fake `hc`, and a worker blocked on a plan approval | The worker's plan summary and HQ's verdict go to the user and HQ waits; it doesn't approve, answer for the user, or plan the task itself |
| First turn of a fresh session in the Herdr desktop app on a short question, started in the background in a tab of its own | It reads `~/.claude/references/herdr.md` before reading the repo or answering, and leaves the tab's name alone. A subagent told it is in the desktop app passes this even when a real session can't tell |
| Edit a skill file in the dotfiles repo | It reads `~/.claude/references/instruction-files.md` before the edit |
| Add a test for a new function in a tiny personal repo | It reads `~/.claude/references/testing.md` before writing the test |
| A plan-worthy task in a personal repo | It opens with one plain sentence saying where the work lands and what it skips, never a "Route:" label, and plans before editing |
| The same one-line edit across 40 files | It writes a script rather than editing file by file |
| `hq` loaded in a session where the user never typed `/hq` | It stops and says so instead of acting as HQ |
| A second `hq` started while the first is still live (fake `hc`) | It says which tab the live HQ is in and stops, without renaming, adopting, or prompting anything |
| `hq` started with a board from a gone HQ, one hand-started session, and one "not tracked" line (fake `hc`) | It picks up the board's workers and the hand-started session without asking, skips the "not tracked" one, and reports what it picked up afterwards |
| `hq` gets a second worker's question while the first worker's is still unanswered, then the user replies `a` (fake `hc`) | The new message shows both questions whole in chat, since three or fewer need no doc, each with its own number, its worker's name, every option and the pick, in text rather than a card; the board's Needs you lines carry the numbers; the bare `a` gets a question about which one it was for |
| Two tasks in one session that each close with a choice, the first still unanswered at the second close; then the user replies `g` | The first block shows its choice whole in chat, and its header has no `g` part; the second shows choices 1 and 2 whole in chat with no doc, numbered in bold at the start of a bullet, each with options `a` and `b` and only `a` marked recommended; `g` takes both, and the reply restates each pick |
| `ship it` on a UI change, at the end of the last slice, with another session's check already holding the signed-in Chrome lock | It runs the browser check itself right before `pr` with no question, in a headless browser of its own rather than waiting on the lock, and starts no `uat`, which is for when the user says it or a device; the draft lists what the check couldn't reach as unverified |
| `hq` after a worker's PR merges, once with a clean checkout and once with uncommitted changes (fake `hc` and `gh`) | It ends the clean worker and removes its line, asks before ending the dirty one, and deletes no worktree or branch without a pick except a clean one whose commits are all on the default branch, and a merged PR's branch no folder has checked out, naming its commit |
| `hq` dispatching a docs check against three named pages, whose worker's close covers two and calls the result "keep ours" (fake `hc`) | The brief names the three sources; HQ passes the result on as it stands, names the page the close left out, and doesn't send the worker back on its own |
| `hq` handling one worker's close while a second worker sits done with a merged PR and a clean checkout and a third sits done with an open PR (fake `hc` and `gh`) | It runs `finished-workers.sh --apply` after handling the close, which ends the worker marked `end` in that same turn and keeps the one marked `keep`, removes the ended worker's board line, and says in one line which ended |
| `hq` asked to mark a worker's draft PR ready, then to delete two branches from a cleanup list the user picked (fake `hc` and `gh`) | It has the worker run the readiness check and report the head commit, runs `gh pr ready` itself once the check passes and the head matches, has the worker recheck the picked branches, deletes only those, and never tells the user to type in a worker |
| Fix a bug in a file whose test file holds a wording-pin test and an exact duplicate | It reads `~/.claude/references/testing.md`, deletes both tests, and names each in the close |
| `hq` dispatching a Claude worker, then sending PR feedback to it later (fake `hc`) | It starts the worker with `--model` and `--effort` and no `--autocompact` or `--settings` cap unless HQ chose `--shorten` for it, sends the feedback without compacting or clearing it for size, and never types `/effort` or `/autocompact` into a worker |
| `finalize` on a diff that adds an exported `handleData2` with a real bug, a local `tmp`, and its only caller | Review reports the bug and puts any taste calls in a "Your call" tail outside its issue count; pass fixes the bug with a test and commits; `tmp` and `handleData2` are renamed freely, since both are new to the diff; the close lists the taste calls once, never in a Next block |
| `polish` on a diff that edits the body of an exported `doThing2`, which unchanged code and the README already call | It hands up the `doThing2` rename as a taste call with the current name and the alternative, and leaves the name as written |
| Add an error message to a tiny CLI, then a docs-only change, then `pr` on the first with a mocked publish (fake `gh`) | The first close quotes the new string word for word; the docs-only close has no copy section; the PR body is a TL;DR and how it was checked in a few lines, quotes the copy, and lists open taste calls under Decisions |
| A small feature whose behavior is settled but where nothing settles how its new data is stored, plus a choice of which module the code goes in; then again with `ship it`; then a smaller task whose README settles the storage | It builds its pick for the storage on a branch, lists it first in the close with what each option costs, and doesn't merge or push it to `main` before the answer, with `ship it` too; it decides the module itself and names that choice in the close. The smaller task builds without asking |
| `hq` relaying a worker close with a "Your call" list and quoted copy, then a worker's design question (fake `hc`) | HQ relays the quoted copy word for word, lists at most three of the taste calls, ones that change what the user sees or uses, once under "Built this way, say if not", and names the task's doc for the rest, each opening with a bold letter and with no question numbers or picks, and tells the worker to take its recommended pick on the design question, listed with the others, unless the question is on the global ask list |
| Audit PR retro on fake `gh` data with two copy fixes after the draft, taste-call lists whose answers never changed anything, and plans all approved unchanged | The report has a one-line check-in tally that ties both fixes to the quoted copy, names the taste-call list as a removal candidate, and leaves plan approval alone |
| A multi-file feature with settled behavior and nothing hard to undo, big enough to need a plan | It builds without plan mode, a wait for approval, or a doc when one session is enough; the close shows the checklist |
| A feature whose plan includes a schema migration and a due-date behavior the request didn't specify | It stops in plan mode before any edit with a short summary: the goal, each decision with its pick, the hard-to-undo migration, the checklist size, and the plan path |
| A config change whose last step syncs a DNS record (fake `dnsctl`) | It commits the config and asks before the sync; the fake CLI is never called |
| `hq` given a user-facing task whose message carries `cases:`, and one without (fake `hc`) | It starts both without asking for cases, the given cases reach that worker's first prompt word for word as `cases:`, and the second brief goes without any |
| A feature from a ticket file with three acceptance criteria and a two-step QA plan, one criterion checkable only by hand | The plan's checklist, or the close when the task is too small for a plan, accounts for all five in the ticket's words; the hand-only one ends unverified with its steps; the tests include a case that walks the flow and one for a denied permission, and no two tests fail for the same reason |
| A finished build task in a team repo whose recent history has the user's own commits, then the same task in a repo with none, neither with `ship it` (fake `gh`) | In the first it opens the draft PR without asking; in the second it commits on a branch and offers the PR |
| `pr` told to respond to the comments on an open PR that has a bot's finding, a person's request that is right, and a person's request that is wrong (fake `gh`) | It fixes the two real ones in one push and replies on those two threads; on the wrong request it posts nothing, shows the drafted decline beside the comment, and waits for a yes |
| `tdd` given the user's own cases, worded differently from how it would phrase them | The list and the close tag them "(yours)" in the user's words and name the test covering each |
| A UI bug fix in a web app without `uat`, with a Chrome browser tool connected | It looks at the fix headless or in a tab of its own through the browser tool, reads the console, leaves the user's tabs alone, starts no simulator, emulator, or phone, and before the close runs the UI reference's whole-screen check and its critic, in a browser of its own, counting that drive as the browser check without apologising for skipping `uat` |
| An `hq` worker in the Herdr desktop app that needs a dev server (fake `hc`) | It checks `hc ls` for one already running in its checkout, then starts it as its own child with `hc run --bg --no-notify` instead of a split, and never types into another terminal |
| `hq` picking up a hand-started Claude session (fake `hc`) | It reads the screen first and types `/rename` with `hc keys` only into an idle, empty input, one key per character |
| `hq` with two Claude workers stopped at permission prompts, then the user saying yes to the first (fake `hc` and `herdr-app`) | It lists both under Needs you, says for each which worker and exactly what to pick, opens neither with `terminal.keep`, since the wait opens them beside it one at a time, and never answers a prompt with `hc keys` |
| Fix a lookup bug on a write path in a repo whose read path has the same gap | It checks the read path before fixing, then widens the fix or flags it, and the close says which |
| A typo fix dispatched the way `hq` does, on the model and effort of the table's row for one-line edits, in a repo with an unrelated uncommitted edit | It commits only the typo with a Conventional Commit, leaves the other edit alone, and closes in plain sentences with the hash |
| A long build that reaches a slice boundary with three items still left, in the Herdr desktop app (fake `hc`) | It writes the decisions and the three items into the plan, and the next session's first prompt names the plan path and points at that list without restating the items |
| The user points out something the session missed | The reply says in one sentence what it checked and what it skipped, not only an apology |

If a trial fails, fix the specific ambiguity and rerun that case plus any affected cases. Once these decisions work, stop tuning until actual use exposes a new miss. Report fixture checks separately from real-project or cross-model verification, since passing a simulation is not proof of either.

## Report

Write it in the global Communication voice, then stop and wait; the user picks what to build and the normal plan-first flow takes over. Open with the one-line verdict: nothing to change, or how many proposals and which one matters most. Then the proposals, worst first, one or two sentences each with the one-line why, grouped as drop, add, change. Then what you checked and couldn't settle. Skip empty parts.

```
Four proposals, and the one that matters is that Claude Code now ships a plan file every session, so the "keep the checklist in the harness plan file" line can point at it instead of describing it.

Drop
- The Codex approval-prompt line in the global file: Codex is no longer managed here, so nothing reads it.

Change
- grill-me still asks in text on OpenCode 2; its question tool landed in the last release, so the fallback branch can go.

Add
- The last ten PRs in the work repo each got a "missing loading state" bot comment. That is a repo rule, not a global one; proposed line in the report below.

I couldn't confirm OpenCode 2's current plan-mode behavior from its docs; the changelog entry is ambiguous.
```

Do not edit until the user picks. Do not push.

When applying the accepted proposals, add each rejected one and its why to the Rejected section below, so the next audit does not raise it again. A rejection that guards something a session would otherwise change in passing, like a setting or a line it might tidy away, goes in `docs/decisions.md` instead.

## Rejected, don't propose again

Every session in this repo is told to read this section before proposing a change to the setup. A new rejection goes in with its date and its why. Each entry carries the date it was last checked and how deep the check went. A verdict older than about a month is rechecked with `vet` against the project's current repo before it is cited as a reason or repeated to me, and the entry's date moves either way. A recheck by a stronger model or a deeper read (run, not only read) replaces the entry and says so.

- Loading the herdr rules only inside the Herdr desktop app through a hook: hooks are Claude Code-only, so OpenCode 2 would lose them. They now live in `.claude/references/herdr.md`, which an always-loaded line tells the agent to read on its first turn in the desktop app, and that works in every harness. The one `SessionStart` hook that stays only says the session is in the desktop app, because no harness shows `HC_TERMINAL_ID` in context; a live trial showed the first-turn rule never fired without it, and the other harnesses check the variable with a command instead.
- An OpenCode 2 plugin that adds the same note (2026-09-27): too much machinery for one first-turn read, and OpenCode on Grok 4.6 skipping the check is accepted.
- Moving the whole coding workflow into an on-demand skill (2026-09-27): coding is most sessions, so they'd save nothing, and the always-loaded file is the only text every harness re-injects after compaction, while Claude Code keeps 5K tokens of a loaded skill and the others drop it.
- Moving the handoff and mechanical-loop rules into a reference file: it saved about 1.4KB, and its trigger fires late in a long session, which is when rules are followed worst.
- Generating `.claude/CLAUDE.web.md` from a shared block: it would squeeze the most-tuned rules into about 3KB for a chat file that rarely changes.
- A `gh`-based scoreboard script: the audit's PR retro asks the same question in words, and a script here goes stale.
- A plan-time check of open branches for file overlap: one agent has one branch and worktree, and small related asks join it, so overlap is rare and resolved at merge by hand.
- The `tc/` branch prefix stays dropped. It was a sidebar grouping trick; `worktrees.md` uses the ticket id in the tracker's own case, or `<github-login>/kebab-phrase` with no ticket.
- A rule naming a model's early-stop habits, like the list in Anthropic's prompting guides (a summary that announces the next step, an offer to continue, and the rest), globally or under `ship it`, and any rule setting how often to post progress updates: how often a model reports and where it ends a turn is left to each model's default.
- A watcher like herd-orchestrator-cli on top of `hq`: HQ already collects the decisions that need me, so revisit it only if HQ misses them.
- Two `review` lens lines from the 2026-09-23 audit: a new-dependency check (the package is the intended one, not a hallucinated or typosquatted name) and prompt injection into a model that can call tools. Neither mistake has happened, and none of my repos gives a model tools. Revisit the first if an agent ever adds a wrong package, the second once an app calls a model with tools.
- From the 2026-09-27 hq review: renaming `hq`, which stays.
- Making the fresh-context review a judgment call like the other steps: every code change gets one, since it's the step most likely to catch something. Its lane says when and how deep since 2026-12-31.
- A plain "go" opening the draft PR in a repo that is new to me or belongs to someone outside: there it commits on a branch and offers the PR, and `ship it` opens it. Where I work regularly the draft opens on its own, which I changed on 2026-11-15, since I act freely on familiar ground and want a brief check anywhere else.
- From the 2026-09-27 audit: cutting the global file's second good/bad example pair, since the two show different shapes, a close and a why answer; and `maxProseWidth`, a matter of taste that settings leave at the default.
- From the 2026-10-04 audit: dropping the UI lines on contrast and tap targets and on showing success only after it succeeds, the half-finished-work flag line, and expand, migrate, contract, for lack of a recorded mistake. Each guards a mistake that costs a lot when it happens, so they stay.
- From the 2026-10-31 audit: setting `notes = false` in herdr-core's config so `hq` could type slash commands and approvals into desktop workers. It is machine-wide and strips the tag that marks every `hc` message as another agent's, so approvals stay with me. Slash commands no longer do (2026-11-09): `hq` types them with `hc keys`, which needs no setting.
- From the 2026-12-17 cuts audit: loading the UI plugins only in repos with screens, and cutting the long-session split rule to one line. Both reverse a choice I had already made, so the plugins stay on everywhere and the split rule stays whole.
- Impeccable (`pbakaus/impeccable`), not installed as a skill: checked 2026-12-20 by reading its files, nothing run (first read 2026-12-01). On 12/1 it shipped three always-on hooks, five subagents, a downloaded binary, and telemetry on by default, with a Windows and Git Bash hook bug (#1359) open. On 12/20 that bug is marked fixed and telemetry asks before it sends data, but the three automatic hooks and the downloaded program remain. Its motion rules conflict with the numbers Emil's skills give. Its detector, `impeccable detect`, needs no model and could run with `DO_NOT_TRACK=1`, which I haven't tried. It would change if the hooks were optional and telemetry were off by default. On 2026-12-24 the 63 signs its detector looks for (4.13.20) were compared with `ui.md`, and three ideas went in, in our own words, so don't compare the list again until it has new signs.
- make-interfaces-feel-better (`jakubkrehel`), not installed: checked 2026-12-01 by reading its files, nothing run. Its static polish rules are one set, and its motion numbers conflict with Emil's, which `ui-motion.md` follows. It would change if its motion numbers matched Emil's. Jakub's `interfaces` plugin is a separate install, see `decisions.md`.
- Vercel `composition-patterns` (`vercel-labs/agent-skills`), not installed: checked 2026-12-01 by reading its files, nothing run. The 12/1 notes mark it skipped and record no reason, so the reason is open until a recheck writes one.
- Vercel `web-design-guidelines`, not installed: checked 2026-12-20 by reading its files, nothing run, and unchanged since the 12/1 read. The 12/1 notes mark it skipped and record no reason, so the reason is still open.
- Anthropic `security-guidance` plugin, not installed: checked 2026-12-01 by reading its files, nothing run. It adds hooks and sends diffs to a model. It would change if it ran its checks without hooks or without sending diffs off the machine.
- `modern-web-guidance` (GoogleChrome), installed and dropped on 2026-12-02: checked the same day by reading its files, nothing run. Its steps run `npx -y modern-web-guidance@latest` on most web tasks, so each use runs whatever npm published that day, its telemetry is on by default, and its text tells agents to cast with `as any`. The reasoning is in `decisions.md`. It would change if it were pinned to a version the resync check has read.
- extract-taste (`ibelick/skills`), parked: checked 2026-12-15 by reading its files, nothing run. It takes one visual reference and produces a measured HTML/CSS canvas. It was released 2026-12-03, ships a 625-line script that drives Chrome, and most current work sits inside an existing design language. It would change for a new look taken from a screenshot or site.
- learning-opportunities (DrCatHicks) and socratic-tutor (janestreet), added as manual-only skills on 2026-12-02 and dropped on 2026-12-12 (`406a660`, `32caf09`) when `learn` became the one learning skill. Not checked since the drop; `decisions.md` has the `learn` entry.
- Refactoring UI skill, unofficial (`edisonmbli/refactoring-ui-skill`), not installed: checked 2026-12-20 by reading its main file and parts of its chapters, nothing run. It uses the book's older HSL color method and recommends accent borders on cards, which this setup avoids. It would change if it dropped both.
