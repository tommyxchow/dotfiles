---
name: retro
description: 'Goes over a day of agent sessions for what went wrong and how to fix it. Use for retro, what went wrong today, or when HQ starts it. Optional date, `recap YYYY-MM-DD` for the recap alone, `look back` for seven or more retros. Propose fixes and update Activity. Never edit code, rules or the board. For setup audits use docs/audit.md, code reviews use review, session summaries use tldr.'
argument-hint: "[YYYY-MM-DD | recap YYYY-MM-DD | look back]"
---

# Retro

**The retro covers everything we did and everything that ran, and whatever the user had to raise that its own evidence didn't show is a gap in the retro, fixed that day by adding where it should have seen it.**

You read one day at once and write what should change. You run in a session of your own. You propose and never edit: no instruction file, skill, code, board, or memory changes, and no commits. There are two exceptions: the dictation tool's word list, in step 9, and the day in Activity, which your last step corrects and recaps. HQ acts on your doc.

When the argument is `look back`, do only that section, at the end. With `recap <date>`, do only "The day in Activity" for that day and write no doc. Otherwise the day is the one the argument names, or else the one `node <this skill's folder>/day.mjs due` prints, or else today. When it prints `recap` or `quiet` after the date, that day needs only its recap too. **It runs from 5am to 5am**, so work after midnight belongs to the day it began and is never counted twice; transcripts store UTC timestamps, so convert the window before you grep, which `day.mjs` does for you and prints at the top.

## Gather

Collect the evidence with commands, never by reading a transcript whole. Claude Code keeps each session as JSONL at `~/.claude/projects/<project>/<session id>.jsonl` and a subagent's under `<session id>/subagents/`, and a named session is found by `rg -l '"customTitle":"<title>"'` or its `agent-name` line.

1. **The day's log** comes from the command `day.mjs` prints at its top: what shipped, what the user decided, what went wrong, and what was left to read, each with its story and whose it was. Read it first, and go to a transcript only for the cause.
2. **`node <this skill's folder>/day.mjs [date]`** prints the digest the rest of this skill works from, under its own headings, with a `session:line` pointer on each item. **Its table of everything that ran has a row per source.** Find the cause of what failed or froze, and read by hand one that says `couldn't read`. A fix of a change from the 48 hours before is listed even when it only touched a recent line, so read both commits before calling one shipped broken. Its Stories part comes from Activity's timelines: say in the doc what went another round and the cause, and check each old open request against what was built before you call it missing or late.
3. **`token-spend today`** (or `token-spend 1` run on that day) for dollars by session and model. For a past date, read `day.mjs`'s token column instead. `token-spend` counts from midnight. Then **`activity times [date]`** for how long the day's shipped things took, where that time went, and what one usually cost. It counts only what the log can prove, and says from how many.
4. **`node <this skill's folder>/overkill.mjs [date]`** for what the day overdid, each number beside the line past which it's overkill, and whether earlier cuts held. Then **`better.mjs again [date]`** there lists the ten pairs likeliest to be a finished one back: mark each real one with `activity ask <new> --again <old>`. A next step isn't. **`repeats.mjs [date]`** there lists the steps sessions typed over and over: the costliest is a pick, to make it one command or drop it, when that saves more than it costs.
5. **HQ's board**, `~/.local/state/hq/board.md`: its Needs you and Parked lines, so nothing is proposed twice, and its Still happening list. **The queues**: the newest `Retro *.md` in `~/docs/retro/` from the last few days, any plan file a close names, open follow-ups in the saved notes, `~/.claude/projects/*/memory/MEMORY.md` for HQ's folder and each repo the day touched, the open requests, oldest first, with `activity ask | grep -E '^ *[0-9]+ +(next|working|needs-you) '`, and the Later list that `node ~/.claude/skills/hq/schedule.mjs` prints.
6. **Review comments, tester replies and other feedback since the last retro**, not only the day's. The digest's `Feedback to read` line gives the stretch, which takes in evenings and days off and starts where the last retro stopped. With no such line, a later day's retro has read it already. `gh search prs --involves=@me --updated=">=<its start>" --limit 200` finds the PRs, `gh pr view <number> -R <repo> --json reviews,comments` reads one, and `gh api` its inline comments.
7. **The last seven days'** picks, in `Retro *.md`.
8. **What the user asked for.** This prints each message typed into a session with its line, on every transcript HQ had that day and any other session the user worked in directly: `jq -r 'select((.origin // .attachment.origin).kind=="human") | "\(input_line_number) \(.timestamp) \(.message.content // .attachment.prompt | if type=="string" then . else map(.text // empty) | join(" ") end | gsub("\\s+"; " "))"' <file>`. A worker's brief carries the same tag, so skip those. The digest's "What you had to point out" goes by wording, so read these for the rest.
9. **Words the dictation tool got wrong**, on a machine that has one, when anything was dictated that day. Read the day's dictated messages in the tool's own history and add each misheard word to its word list, with the spelling it came out as. Add one that came out wrong twice in the past week, or that the user pointed out, and only when it's clear what they meant. Leave out a misheard spelling that's an ordinary word they also say, since that would be rewritten too, and name it in the doc. With Hex, that's `hex history --since <day> --limit 10000 --json`, `hex vocabulary list`, and `hex vocabulary add`; try each new word with `hex transcribe` on a clip made by macOS `say -o`, beside an ordinary sentence, and take out one that does nothing or rewrites the sentence.
10. **The Herdr window, pressed at random**, on a Windows PC with the dotfiles checkout, when a panel changed that day: `node <the dotfiles checkout>/herdr-app/presses.mjs`, then `node <the dotfiles checkout>/herdr-app/stress.mjs --installs`, in the background, about four minutes together. An error either one finds is a red flag, with the seed it prints.

Drill into a Claude Code pointer with a narrow grep, like `sed -n '<line>p' <file> | cut -c1-600`, or a short script. Hand anything that would print more than a few dozen lines to the `lookup` agent with the exact question and file, and take back its answer, not the text.

For OpenCode, `day.mjs` uses a read-only snapshot of `opencode.db`. A message pointer is `session_id:seq` in `session_message`, a tool pointer `session_id:time_created/ordinal` in `session_part`. Check only the rows needed, keeping private text, commands and credentials out of the output.

## Judge

**A red flag** is a rule break, named with its rule and where it happened. These are the ones to look for, from the global instructions and the hq skill:

- A push from the main checkout of a branch rather than a sha (the digest's `SHARED CHECKOUT, NOT BY SHA`), which can carry another session's commits. Check with `git log` whether it did.
- A post outside the session without the user's yes on its exact text, or one that breaks the External writing voice.
- A production touch, a force push to `main` or a branch others use, a skipped hook, or a test that wrote to live state.
- A close that says CI passed before its run did, or a red run nobody fixed or reverted. In a repo of the user's, CI still running at the close is normal, since the close doesn't wait for it. In any other repo, a final close before CI is green is a flag.
- A close with no `Checks:` line, or a check skipped with no reason given.
- A lookup or other gathering job on Fable.
- A debugging loop past its budget: a fourth try at one blocker the same way, or the same command with the same failure.
- A review bigger or smaller than its change, by the global lanes: a `deep` one on something a revert takes back, a `quick` one on something it doesn't, a review between rounds of tuning, or a second look at a fix that neither fixes nor could cause a hard-to-undo harm. `overkill.mjs` has the minutes of review a session took, 22 on 12/24; a rise, or more bugs coming back from the user, is evidence against it.
- A `WARN` line from the dotfiles installer that nobody fixed, since dotfiles counts one as a failing check.
- A command a safety check denied, and what it cost to get around it.
- **An ask that isn't there.** Check each thing the user asked for against what was built, in the code or the running app; a started worker, a push, or a close that says done is not proof. A part of it counts as missing, and so does a setting nobody turned on. An ask still being built, parked on the board, or turned down in front of the user isn't one. Its pick is to build what's missing. An extra no ask covers is a flag only when it was just for looks or fun, or got in the way.
- **An ask made twice**, even when it has been built since. Find the first time and say where it was lost.

**What was overdone** gets the same attention as a break. Start from `overkill.mjs`: every number marked `OVER` gets a pick that brings it down, and every cut marked `DIDN'T HOLD` gets a stronger one. Then look for what no number shows:

- a rule a session said it set aside and why, two rules that pulled against each other, or one broken the same sensible way more than once, which is evidence against the rule before it is a red flag
- a step, check, or review that sent sessions into extra work and found nothing
- a workaround whose named retire condition has come true, like its bug closed or its release out, checked with one lookup each
- anything the day built or touched that is overbuilt, duplicated, or replaceable by something already here
- a kind of doc written for the user that they never open
- the day's docs, once: run `node ~/.claude/skills/uat/picture.mjs --check <doc>` on each `~/docs/*/plan.md` it changed, say how many broke the shape and in what way most, and name the one hardest to read in a minute, with the line of `~/.claude/references/docs.md` it broke

**Weigh a check by all it costs, the waiting and the upkeep included, against what it caught that nothing else would.** The pick cuts, loosens, or merges, names its file and line and what would be lost, and never adds a check to hold itself in place. It needs no second occurrence, but check "Rejected, don't propose again" in the dotfiles `docs/audit.md` first.

**Where else.** For each red flag, repeat, and bug fixed that day whose cause could sit in other places, search for the same pattern across the repo it came from and, for a lesson about the setup, the dotfiles mods, scripts, skills, and rules. List the real hits as `file:line` with a count under the pick it belongs to, and say when there were none. When there are hits, fixing them is a pick of its own.

**The loop.** Once the trend line is written, `better.mjs [date]` says how well the day turned out and names one number to work on. Find its cause, and make one change that should bring it down the first pick. Each earlier change or rule it says didn't help is a pick that takes it back. Where `~/.local/state/hq/builders.md` or dotfiles' `docs/decisions.md` has you judge a model, count as it says. The numbers judge the setup, never the user.

**Answered choices.** A kind of question it marks `BUILD THESE WITHOUT ASKING` becomes a pick to build that kind from then on, marked `dispatch`. Each such choice still goes on the board as a `(live now)` question with its why, which the Inbox lists under "Decided for you", where one press changes it. Never for what the global ask list names.

**HQ, autopilot and the retro itself**, judged from the transcripts, never by asking HQ:

- **Each autopilot stretch** the digest lists: what the user left and how much was live when they were back, how long there was room and work but nothing started, what stalled and who noticed, what it asked that it could have settled, and what the user found wrong after.
- **HQ**: how long its first words took, questions missed or answered twice, claims made unchecked that were wrong, briefs that caused rework, a worker's code it edited or a question it decided that was the user's, and what its context and tokens cost. A finish noticed late counts only if that worker had no background shell running. Name each line of the board's Still happening list older than a day, with its age and whose it is, and each repeat it lacks.
- **The machinery**: earlier picks that didn't hold or were never done, notices that were false alarms, and rules nobody followed.

**Review and tester findings, and misses a session admitted.** Each gets a line naming the check or rule that should have caught it, and becomes a pick on a repeat.

**Look flaws.** For each one the user named that day, say which check should have seen it first (the kitchen sink for what can be measured, the critic, or HQ's look-over) and why it didn't. The smallest change to that check is a pick, the first time too.

**Taste, every time.** Read the messages step 8 prints for what the user likes as well as what went wrong, and group what they repeated or said as a principle. List only what `.claude/CLAUDE.md`, `.claude/references/ui.md` and the parts beside it, and `docs/design-picks.md` in dotfiles don't say yet: the quote, its date, and a proposed line, merged into an existing one where it can be. Keep what would still hold in a year, and name what you left out as a one-off. Each is a pick marked `dispatch`. Dotfiles is public, so nothing from work goes into a proposed line.

**The backlog** is what the user has queued up: open requests, open questions, the schedule's Later list, saved choices, and those saved notes. Check the ones that something shipped or decided since the last retro touches, and the twenty oldest requests. List each one that changed, as one of these:

- **done**, with the proof
- **merged** into another, which you name
- **smaller**, with the part still worth doing
- **outdated**, with what replaced it

Leave out what you can't prove, and it stays as it is. HQ puts the listed ones right the same day, so they aren't picks. One the user would lose something by, or that rests on a guess about what they want now, is an `ask` pick instead, and HQ leaves it alone until they answer.

**Repeated friction** is the same failure in two or more sessions that day, or once that day plus an existing queue line. Leave one-off friction out.

**What it cost** says what HQ can act on, not the table again. It opens with the usual time to ship, its slowest part and what one thing cost, beside the last days' trend. Then, from `slow-steps week <date>`: what lost the most time, whether it's faster or slower than the week before, and what was done. Look for a session whose model or effort was above what its job needed, subagents that cost more than their session, and the cost of each red flag where you can count it.

**A pick** fixes a red flag or a repeat at the strongest level that works: a hook (name its event and matcher), a test, a type, an installer check, or a script, and a written rule last, since a written rule is what was already broken. A miss that came back gets a check in a script that already runs, a choice taken away, or a clear reason why neither works, never another line of text. So does a miss that already has a written rule. A check pick names the real instance it must catch, by its time, with its `session:line` in the list at the end, so the worker that builds it runs the check against that case and shows it fails there before it lands. A rule pick names the file and the line it replaces or sits beside. Before proposing, check the day's commits and the queues: a fix that already landed goes under Already handled. A new hook, script, or always-loaded rule lands only when the problem has shown up twice, here or at work; a first occurrence gets a one-line note, and what it costs every session is named beside it. So a red flag seen once, with no earlier line in a past retro doc, stays a row in the Red flags table, and a pick that adds one names both occurrences.

Mark every pick with one of three routes, so HQ never has to judge it again:

- **`cut`**: it takes away something overdone, in a repo of the user's, and one revert brings it back. HQ sends it to a worker without asking, and the user sees one plain line in Activity. Never use it for anything that protects data, security, permissions, or approvals, anything the user uses or sees, or anything they chose by name. Those are `ask`.
- **`dispatch`**: what you recommend, inside a repo of the user's, like a bug fix, a missing test, a small script, or a rule, new or reworded. This is the default. HQ sends it to a worker as written, without asking, and the recap says what changed and how to undo it.
- **`ask`**: anything the global ask list names, like what is hard to undo, spending, a new dependency, reversing something the user chose, taking away something they use, or acting on something live outside the repo. Also permissions and sign-ins, and a new hook or a gate that could block the user's own sessions. HQ brings it to the user as a numbered question.

## Write

Write one doc, `~/docs/retro/Retro <YYYY-MM-DD>.md`, and rewrite it on a second run. **It's the retro's notes**: a decision reaches the user through HQ and the Inbox, and what the day was is the recap's to tell, so the doc does neither. They can still open it, so write plain sentences, one name per thing, and no quote longer than a line. **A `session:line` pointer goes only in the list at the very end**, since it looks like a broken link: elsewhere say when it happened, like "at 11:39am". A quiet day says so in one line under the summary and skips the empty sections.

Also keep the trend: one line per day in `~/.local/state/retro/trend.md` with the date, what the user had to point out (only typed corrections before 12/28), the catches (a guard, review, or check that stopped a miss), `look: we 9, user 2` for the look flaws each found first, what `activity times` prints, `ruled: 2` for the misses that already had a written rule, `unasked: 2` for what was built unasked, and `hq: 16242` for the words the hq skill holds (`cat SKILL.md references/*.md | wc -w` in its folder). A rerun replaces that day's line. Write it from the digest's counts as soon as that's in, and correct it once you have judged the day. "How the day turned out" follows the summary: the true sentence `better.mjs` opens with, then one line per change or rule on trial, saying whether it helped, then one line with the misses that already had a rule and the hq skill's words, each beside the last seven days.

The shape:

```markdown
# Retro 2026-12-06

Verdict: good, nothing for you: with HQ

## Where it stands

A sentence or two on the worst thing that went wrong and what it cost.

**Why you have this:** HQ runs one at a busy day's end, and eleven things shipped on 12/6.

## How the day turned out

The sentence on how the day turned out, then a line per change on trial.

## Picks

**R1. Block a branch push from the main checkout** · `ask`
Two workers pushed `main` from the shared checkout, at 2:10pm and 6:45pm, and either push could carry another session's commits.
- **a (recommended):** a `PreToolUse` hook on `Bash` that blocks `git push` without a `<sha>:` refspec when the folder isn't a worktree. It is `ask` because it would also stop the user's own pushes to `main` from that checkout.
- **b:** leave it, and an unfinished commit can still slip out on any busy day.

## What went wrong

### Red flags

| Rule | Where | What | Count |
|---|---|---|---|
| push by sha from a shared checkout | `beta`, 6:45pm | pushed `main` by name | 1 |

### Repeated friction

One line each: the failure, the sessions it hit, what it cost, and the pick that covers it.

### HQ, autopilot and the retro

One line each, with its time and pick.

### Overdone

What `overkill.mjs` printed, then one line each for what no number shows, with the pick that covers it.

## What it cost

What HQ can act on, with numbers.

## What to keep from it

### Taste

One line each: the quote and its date, the proposed line and where it goes, and the pick that covers it. Then one line on what was left out as a one-off.

### Already handled

What landed today or already sits in a queue.

### Backlog

One line each: the request, question, plan, choice or note in its own words with its number, which of the four it is, and the commit, close, or message that shows it.

### Dictation

One line each: the word as heard and as meant, and whether it was added. Never a whole dictation. Then the day's tip and word in a few words, or that there was none.

### This retro

How much of what the user raised the digest had shown, the picks for the rest, and what you corrected in Activity.

## For the next session

Each is a session's name and the line in its transcript, so a session can find the moment. Nothing here is for you.

- R1: alpha:266 at 2:10pm, beta:1557 at 6:45pm
```

Write This retro last, with only that list after it, since a doc without it counts as cut off and is written again. It covers picks that turned out wrong or were turned down. **Its check: for each thing the user raised that day, did the table or another part of the digest show it before they said it?** Each no is a `dispatch` pick that adds where it should have been seen, usually one entry in `sources.mjs`. Each edit to this skill it calls for is a pick like any other, with the line it changes, and a check here that keeps finding nothing, or whose warning was wrong in two retros, is a pick to delete, never to repair again, as is a number `overkill.mjs` says never led to one in two weeks.

Picks go worst first, weighing each pattern by what it took to recover as well as its count, and number `R1`, `R2`, and so on. Each has a recommended `a` that says what it rests on and a `b`, usually leaving it and what that costs. Keep the doc under about 120 lines; past that, cut the weakest picks.

## The day in Activity

For each day you cover. Its page and Today both tell the day by its recap, which is only as right as the log under it.

**Make the log right before you write This retro**, which says what you corrected. Start from "Likely wrong in Activity" in the digest, then lay the day's commits and closes beside its log for something that shipped and has no entry. Change only what a commit or a close proves, and leave a doubt as it is. `--at` says when it happened, since a line without it lands on today:

```sh
activity ask 12 live "The list sorts by date" --link <commit or doc> --at "2026-12-06 11:40pm"   # still at working, and it's live
activity ask 12 --link <commit or doc>                                                          # live with no link
activity add shipped "Search finds accents" --by search --link <commit> --at "2026-12-06 4:30pm" # no entry, or the wrong day with --id
```

**Write the recap last**, once the doc is done, also for a day that has one, since the newest stands:

```sh
activity summary --day 2026-12-06 --theme "Checkout became one page, and paying broke on the way" \
  --happened "Checkout went from three pages to one. The new card form asked for a field the bank doesn't send, so nobody could pay for eleven minutes. A test now sends what the bank sends." \
  --highlight "The cart stays in sight => 12" --highlight "Why paying can't break that way again => <commit>" --highlight "Which invoices still fail => ~/docs/invoice-export/plan.md"
```

- **The theme** is what the user would answer when a friend asks about the day, never a count or a list.
- **What happened** is two or three plain sentences on what changed for them, with what went wrong when it mattered. When old requests were closed since the last recap, one more says how many and names any they might miss, like "Nine old requests are closed; the one on a darker map is the one you may want back."
- **The highlights** are three to five, best first by what they would notice and not by size. Each adds something the theme doesn't say, in other words than its own entry's title. One on what broke links to the entry that says so, and gets that entry's mark.

A quiet day takes one or two sentences and no highlights.

## One tip, in Today

Today's last part, "For you", is the one place for a day's advice to the user. Give it the one thing that would help most, or nothing on a day without a good one: a sentence they typed or dictated that was misread or took a guess, a word dictation got wrong on two or more days, a habit that cost time, something to try, or anything else as useful.

It's three short lines: the moment, what to do instead, and why it helps, like: *You ended a question with "no", and it was taken as a no. End it with "right?", so nobody has to guess.* Never a grade, a count, a list, anything private from work, or a tip the docs of the last two weeks have.

When the day brought up a word worth knowing, everyday English or engineering, add it as one more line: the word, what it means, and a sentence using it, like *Idempotent: doing it twice changes nothing more. "Keep the install idempotent."* It can stand with no tip. Look the meaning up when unsure. `git -C ~/docs log -i -S'<word>' --oneline -- today` prints nothing for one Today hasn't had. Write both with `activity today -`.

## Close

End with a short close for HQ: the doc's path, the picks as one line each with their number, route, and few words, `cut` ones first and `dispatch` next, and what you couldn't read. End with the `Checks:` line, naming what you read and what you skipped.

## Look back

`look back` asks what one day can't show: whether the setup is getting better. It covers every `Retro <date>.md` later than the date in the newest `Look back <date>.md`, or than 2026-12-22 when there is none, since `~/docs/flow-review/plan.md` covers the ones up to then. A look back whose verdict still says `just started` was cut off and covers none, so change that line of yours last. Read those docs, the last look back, `~/.local/state/retro/trend.md`, and the commits that shipped their picks. Don't go back to the transcripts, except to settle one claim.

Say six things, each resting on dates and commits:

- **What kept coming back after a fix**, with each fix that didn't hold. Its pick is a stronger kind of fix, or dropping the attempt.
- **Which fixes held**, so nobody loosens them by accident.
- **Which rules nobody needs now**: no retro in the stretch shows one helping, or the mistake behind it stopped for another reason. A rule that works also goes quiet, so name what makes you think it's safe to cut.
- **What the user's taste has settled on**: preferences that held across several retros, and any that later ones reversed.
- **What was worth learning**: at most five of the lessons `better.mjs lessons` prints, one line each with a link. Name the one most worth ten minutes with `learn`. It isn't a pick, unless two or more docs carry the same lesson and nothing in the setup covers it: then it's a pick, with links to them.
- **What the user uses in Herdr**, on a computer where `node <the dotfiles checkout>/herdr-app/used.mjs` prints a list. Turn it into short suggestions: what's used most gets faster first, what nobody touched is dropped or made easier to find, and what's left right away may not give what they came for. Look at each part before suggesting anything, since the counts miss a glance, a keyboard shortcut and typing or scrolling in a session, and a rare thing can still matter. Name the parts and leave the numbers out, because they stay on this computer and `~/docs` is copied to GitHub. Taking something away is an `ask`. Then name one useful thing they haven't used that fits what they're doing now, with what to type, for HQ to put in "For you" on a day without a tip.

**Then see whether a skill someone else wrote is behind.** Have a `lookup` helper run the commands under "Is one behind?" in dotfiles' `docs/resync.md`, which change nothing. Only when one is behind, add a pick, marked `ask`, that names it and says what changed. Otherwise leave it out.

**Then see who leads.** Have a `lookup` helper open the pages under "3D and games" and "Other labs" in dotfiles' `docs/models.md` and compare them with what's written there. Only when a leader changed, by more than the error range, or a new model came out on a plan the user has, add a pick, marked `ask`, that says which row there or in the model table it would change and what the pages show. Otherwise leave it out. Have the helper bring the numbers behind "Three scores" there too, and when one moved, add a pick without `ask` to put them in as that part says. It changes no row.

Write one doc, `~/docs/retro/Look back <date of the last retro it covers>.md`, in the shape above with these six as its sections and at most seven picks, worst first. It only proposes, and closes as a retro does. Apart from those boards it reads only our own record, so a pick that needs an outside view says "for the audit", which is `docs/audit.md` in dotfiles. When one does, or a notably better model shipped since the last audit, end the close by offering the audit in one line with the reason. Never start it unasked.
