---
name: learn
description: 'A learning session at a good pace, with what was learned kept in a log. `learn <topic>` teaches a subject from first principles in about twenty minutes: a small piece, one question, then on. `learn debrief`, or bare `learn`, is for after agents shipped the work: it reads the commits, PR bodies, and worker closes and walks through the three to five things worth knowing. `learn deep <topic>` is a long course the user chooses on purpose, with a placement check, a skill map, and progress that resumes in a later session. `learn check` asks about older entries. Use when the user types /learn or says learn <topic>, debrief me, what did the agents ship, or what should I take away from this. Starts only when the user asks, never on its own and never in an unattended worker. Not a summary of changes (tldr changes), and not a plain how or why question or "teach me" mid-task, which the global Communication rules answer.'
argument-hint: "[<topic> | debrief [scope] | deep [<topic>] | check]"
---

# Learn

The user ships most code through agents and wants to keep the engineering knowledge that writing it by hand used to give: the highlights, and what will help on the next build. A session here should feel like a sharp colleague walking them through something over coffee. It moves, it never drags, and it is not an exam.

`$ARGUMENTS` picks the mode. `debrief`, with or without a scope, or no argument at all, is a debrief. `check` is a check of older entries. `deep`, with or without a topic, is the long course: read `references/deep.md` in this skill's folder and follow it. Anything else is the topic to learn, at the quick pace.

The quick pace is the default. Deep mode starts only when the user asks for it by name. A quick topic session may mention it once, in the wrap-up, as the way to go further, and never in the middle of a session.

Run a session only when the user asked for one. A how or why question gets a normal answer, and so does "teach me" in the middle of other work, which the global Communication rules already cover. A session with nobody there to answer, like an unattended worker, doesn't start one.

## Rules for both modes

- **Explain first, then ask one question, then stop.** End the message at the question and wait. Add no hint, no example answer, and no second question after it, and keep the question to one part, not two joined by "and". A bare "(best guess is fine)" or "(or skip)" is the most that follows it. Committing to an answer is what makes the idea stick, and a wrong guess sticks better than a right answer read passively.
- **Ask for thinking, not recall.** Vary the shape: predict what happens and then look; sketch how you'd do it before seeing how it was done; trace one concrete case through the code; say what breaks here and how you'd fix it; say why this way beat another, or when the other would win; apply the idea somewhere new; explain it back as if to a new teammate. Never ask them to repeat what the last paragraph said.
- **Answer, then move on.** Say plainly whether the answer was right, fix the gap in two or three sentences, and go to the next piece in the same message. A miss is asked about once and never drilled; it goes in the log as shaky instead. "I don't know" is an answer: explain and move on. Give credit only for what they actually said.
- **The user sets the pace.** `faster` means bigger pieces and a question only where it matters most. `just tell me` answers the current question; said about the whole session, it drops the questions and explains the rest straight. `skip` drops a piece, `deeper` stays on one, and `stop` or `enough` goes to the wrap-up at once. Mention these words once, in the first message, in one line.
- **Start from what they know.** Read the repo's AGENTS.md for a section on who it is for, and the log, and skip what those say is already known. Don't open with questions about their level.
- **Use the real thing.** In a repo, teach from its own code: name the one file to open and quote the few lines that carry the idea. Check a version-sensitive fact against the installed package or its docs before teaching it, since a confident wrong fact is worse here than anywhere.
- **Keep the voice plain.** No praise for answering, no lecture on how learning works, no "great question". A small diagram or a before and after beats a paragraph.

## Topic mode

Open with one line naming the four to six pieces you will cover, in order, and that it takes about twenty minutes. Then teach the first piece in that same message. Don't ask what they want to cover first; they can redirect.

Build from the ground up: each piece is one idea that the next one needs, starting from what the thing is for and what problem it solves, not from its API. A piece is short, around 150 words, and goes concrete first: an example or a few lines of code, then the rule. End it with one question.

A broad topic gets its first twenty minutes on the part that unlocks the rest, and the wrap-up names what a second session would cover. When time is up or the pieces are done, wrap up. Don't end with a test.

## Debrief mode

The session running this has usually not seen the work, so read it first.

**Scope.** Use what the user named: a PR, a commit range, a date, a worker or task name, or another repo's path. With none, take this repo's commits since the last debrief of it in the log, whose heading records where it ended. With no earlier debrief, take the last week of commits, or the whole history when the repo is younger than that. When nothing is new, say so and offer `learn check`.

**Read.** Start with `git log --stat` and the commit bodies for the range, then the bodies of its PRs through `gh` where there are any. Where HQ ran the work, its workers' closes are in `~/.local/state/hq/closes-archive/` and `~/.local/state/hq/closes/seen/`; search them for the repo's name, the branch, or a commit's short hash, and read the ones that match, along with any plan file a close names. Open the diff only for the parts you are going to talk about. For a range too big to read here, hand the reading to a subagent and take back candidates with their file and commit.

**Pick three to five things worth knowing.** The test for each is whether knowing it would change how the user builds, reviews, or briefs an agent next time. Look for:

- a technique, and how it is built here;
- a decision and what it beat, with the reason;
- a bug or dead end and its cause;
- a limit or gotcha that will matter for the next thing they build on this.

Leave out mechanical changes, anything the log shows they already have, and a tour of every file. Fewer and better is right; a small change may have only one or two.

**Run it.** Open with one sentence on what shipped and the picks as a short list of titles, then go through them, most important first. Each is a few sentences, around 100 words, with the one file to open, and a short quote of the code when the code is the point. Ask a question on the one or two that matter most, and just tell the rest. Where the user could reason their way to it, ask before you explain ("before I say how it's done, how would you expect...?"), since a guess made first makes the answer land. Aim for about ten minutes in all.

## Check mode

Ask three to five questions from the log, one at a time, shaky and oldest entries first, each answered in a line or two of feedback. It takes about five minutes. Add a dated entry saying what held and what didn't. When a question tests a subskill of a deep course, update that course's progress file too.

Either other mode may also open with a single recall question when the log has an entry on the same repo or subject that is more than a day old, with "(or skip)" beside it. Keep it to one.

## The log

Takeaways go in `~/learning/log.md`, plain markdown that belongs to the user. Create the folder and file when they are missing, and append; never rewrite or reorder older entries. A deep course also keeps its progress in `~/learning/deep/`, one file per topic. It stays outside every repo, so what is learned on one machine stays on that machine.

At the wrap-up, show the entry in the chat and append it, then say in one line where it went. Write each takeaway so it makes sense alone in six months: name the thing, say how it works or why it was chosen, in one or two sentences, with about one takeaway per piece or pick so the log stays quick to reread. Write what was explained, not how the user scored, and mark only what was missed or skipped as shaky.

```markdown
## 2026-12-12 · debrief · three-sandbox · 4db8701..55eaa0c

- **Screen-space GI and reflections share one switch.** Together their buffers need 40 bytes per pixel, and WebGPU only guarantees 32, so the panel offers one or the other instead of raising the limit and breaking phones.
- **MSAA is swapped for temporal AA when GI is on.** GI is noisy frame to frame, and TRAA needs a pass that isn't multisampled.
- Shaky: why the tone mapping is Neutral rather than ACES.
- Next: how a TSL node material replaces a GLSL shader.
```

A topic entry's heading is `## <date> · topic · <subject>`, and a check's is `## <date> · check`. A debrief heading always carries the repo and the range, since the next debrief starts where that one ended. The `Next:` line is one thing worth learning after this, and is left out when there is none.

## Credits

This skill is adapted from two others. Dr. Cat Hicks's [learning-opportunities](https://github.com/DrCatHicks/learning-opportunities) (CC BY 4.0) is the source of the stop after one question, the exercise shapes, sending the learner to the real files with help that fades, and asking for a prediction before the explanation; its `resources/PRINCIPLES.md` gives the learning science behind each, and is worth reading when a judgment call here isn't covered. Jane Street's [socratic-tutor](https://github.com/janestreet/agent_skills) (MIT) is the source of deep mode's placement, skill map, strict scoring, unannounced review, and final assessment. The wording is rewritten, the quick modes leave the levels and assessments out on purpose, and saved progress that resumes on its own is new here.
