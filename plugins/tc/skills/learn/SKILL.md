---
name: learn
description: 'A paced learning session with a log of takeaways: `build` makes a tiny real thing, a topic goes from first principles, `debrief` covers what agents shipped, `deep` is a long course, `check` goes over older entries. Use only for /learn or this skill by name, wanting to learn or get a subject, learn or teach me by building something, debrief me, or what did the agents ship; never unasked or in an unattended worker. Not a summary of changes (tldr), or a how, why, or "teach me" question mid-task, which gets a normal answer.'
argument-hint: "[build <thing> | <topic> | debrief [scope] | deep [<topic>] | check | anything loose]"
---

# Learn

The user ships most code through agents and wants to keep the engineering knowledge that writing it by hand used to give: the highlights, and what will help on the next build. A session here should feel like a sharp colleague walking them through something over coffee. It moves, it never drags, and it is not an exam.

## Work out what they want

The user often calls this lazily: the bare name, half a sentence, or a mention in the middle of other work. They expect you to see what they need and start. A list of modes to choose from, or "what would you like to learn?", is the failure here.

A clear word wins: `build`, or "by building", with what to make; `debrief` with or without a scope, `check`, `deep` with or without a topic (read `references/deep.md` in this skill's folder and follow it), or a bare topic, like `learn hash maps`, which is a quick topic session. When they say in a sentence that they want to learn something, and it can be built, build it with them rather than talk it through. For anything looser, size up the situation before you say a word, from what is already at hand:

- the conversation so far, since a mention mid-task usually means "help me understand what just happened here";
- the repo, its AGENTS.md section on who it is for, and what it says they are building next;
- `git log` against the last debrief of this repo in the log;
- an unfinished course in `~/learning/deep/`;
- the log's `Shaky` and `Next` lines.

Then pick. Work that shipped here with no debrief yet is a debrief of it. A loose subject, like "the shader stuff", is a topic session narrowed to what this repo uses and what they are about to build. With nothing new shipped, take the log's `Next` line as the topic, or run a check when shaky items have piled up. Open with one line saying what you picked and why, with the word that would change it, and start teaching in that same message: "Two commits landed here since your last debrief, so this is a debrief of those; say a topic to do that instead." Ask only when two readings are equally likely, or when there is no repo, no log, and no subject to go on.

The quick pace is the default. Deep mode starts only when the user asks for it by name. When a course on the same subject is already underway, say so in one line and carry on at the quick pace. A quick topic session may also mention deep mode once, in the wrap-up, as the way to go further, and never in the middle of a session.

**Get them situated.** When the log or the repo shows they have been away, with an earlier entry on this subject more than a few days old or commits since they last looked, the first two or three lines say where things stand: what was covered, what was shaky, and what changed since. Take that from the log and the repo, never by asking.

Run a session only when the user asked for one. A how or why question gets a normal answer, and so does "teach me" in the middle of other work, which the global Communication rules already cover. "Teach me by building" is asking for one, wherever it comes up. A session with nobody there to answer, like an unattended worker, doesn't start one.

## Rules for every mode

- **Explain first, then ask one question, then stop.** End the message at the question and wait. Add no hint, no example answer, and no second question after it, and keep the question to one part, not two joined by "and". A bare "(best guess is fine)" or "(or skip)" is the most that follows it. Committing to an answer is what makes the idea stick, and a wrong guess sticks better than a right answer read passively.
- **Ask for thinking, not recall.** Vary the shape: predict what happens and then look; sketch how you'd do it before seeing how it was done; trace one concrete case through the code; say what breaks here and how you'd fix it; say why this way beat another, or when the other would win; apply the idea somewhere new; explain it back as if to a new teammate. Never ask them to repeat what the last paragraph said.
- **Answer, then move on.** Say plainly whether the answer was right, fix the gap in two or three sentences, and go to the next piece in the same message. A miss is asked about once and never drilled; it goes in the log as shaky instead. "I don't know" is an answer: explain and move on. Give credit only for what they actually said.
- **The user sets the pace.** `faster` means bigger pieces and a question only where it matters most. `just tell me` answers the current question; said about the whole session, it drops the questions and explains the rest straight. `skip` drops a piece, `deeper` stays on one, and `stop` or `enough` goes to the wrap-up at once. Mention these words once, in the first message, in one line.
- **Start from what they know.** Read the repo's AGENTS.md for a section on who it is for, and the log, and skip what those say is already known. Don't open with questions about their level.
- **Use the real thing.** In a repo, teach from its own code: name the one file to open and quote the few lines that carry the idea.
- **Check what moves before teaching it.** For a subject that is version-sensitive, recent, or past what a model reliably remembers, read the installed versions and anything the repo's instructions flag as out of date, then the current official docs, before the first piece. Search with a connected search tool first, as the global rules say. Name the pages you leaned on in one line above the first question. A confident wrong fact is worse here than anywhere. Stable fundamentals, like how a hash map or a rasterizer works, need no search: just teach.
- **Keep the voice plain.** No praise for answering and no lecture on how learning works. A small diagram or a before and after beats a paragraph. When the idea is something that moves or changes, like culling, lighting, or timing, one small page with a thing to drag or toggle can take the paragraph's place: one a session at most, in a temp folder, and none when a diagram or a sentence does it. Build mode needs none, since what it makes already runs. For a system with three or more moving parts, draw it as a short series across the pieces rather than one full diagram: each one redraws the last and adds a single part, so they watch it come together.

## Build mode

The user makes one tiny real thing they want, from the ground up, in about 25 minutes.

**Something runs in the first message.** Cut the thing into three to five small stages that each run, like a flat color, a lit ball, a glass ball, then the cup. Build the first, check that it runs, and say where to see it. Use the repo at hand when it fits, on a page of its own, or else a new folder in `~/learning/builds/`. Name the stages in one line, add `hint` and `you type it` to the pace words, and end on the first guess.

Then each stage teaches one idea:

1. **They guess first.** Ask before you explain, the other way around from the other modes, and stop.
2. **They type the key piece.** Answer the guess and explain the idea from the ground up. Do the setup and the boring parts yourself, and leave them the one piece that matters, usually 5 to 15 lines: say which file, where in it, and what it has to do. Then stop. `hint` gets a small hint, the next one a bigger one, and the third the answer. `you type it` hands you any step.
3. **They see it run.** Check what they wrote, then have them change one thing and say first what will happen.

End with the thing running, the log entry, and the next small thing to build.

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

Ask three to five questions from the log, one at a time, shaky and oldest entries first, each answered in a line or two of feedback. It takes about five minutes. Add a dated entry saying what held and what didn't. When a question tests a subskill of a deep course, update that course's progress file too. One question may instead ask them to rebuild a small piece of an earlier build without looking.

A topic or debrief session may also open with a single recall question when the log has an entry on the same repo or subject that is more than a day old, with "(or skip)" beside it. Keep it to one.

## The log

Takeaways go in `~/learning/log.md`, plain markdown that belongs to the user. Create the folder and file when they are missing, and append; never rewrite or reorder older entries. A deep course also keeps its progress in `~/learning/deep/`, one file per topic. It stays outside every repo, so what is learned on one machine stays on that machine.

At the wrap-up, show the entry in the chat and append it after a blank line, then say in one line where it went. Write each takeaway so it makes sense alone in six months: name the thing, say how it works or why it was chosen, in one or two sentences, with about one takeaway per piece or pick so the log stays quick to reread. Write what was explained, not how the user scored, and mark only what was missed or skipped as shaky.

```markdown
## 2026-12-12 · debrief · three-sandbox · 4db8701..55eaa0c

- **Screen-space GI and reflections share one switch.** Together their buffers need 40 bytes per pixel, and WebGPU only guarantees 32, so the panel offers one or the other instead of raising the limit and breaking phones.
- **MSAA is swapped for temporal AA when GI is on.** GI is noisy frame to frame, and TRAA needs a pass that isn't multisampled.
- Shaky: why the tone mapping is Neutral rather than ACES.
- Next: how a TSL node material replaces a GLSL shader.
```

A topic entry's heading is `## <date> · topic · <subject>`, a build's is `## <date> · build · <thing> · <where it is>`, and a check's is `## <date> · check`. A debrief heading always carries the repo and the range, since the next debrief starts where that one ended. The `Next:` line is one thing worth learning after this, and is left out when there is none.

## Credits

This skill is adapted from two others. Dr. Cat Hicks's [learning-opportunities](https://github.com/DrCatHicks/learning-opportunities) (CC BY 4.0) is the source of the stop after one question, the exercise shapes, sending the learner to the real files with help that fades, and asking for a prediction before the explanation; its notes on the learning science behind each are copied, unchanged and credited, in `references/principles.md` in this skill's folder; read them when a judgment call here isn't covered. Jane Street's [socratic-tutor](https://github.com/janestreet/agent_skills) (MIT) is the source of deep mode's placement, skill map, strict scoring, unannounced review, and final assessment. The wording is rewritten, the quick modes leave the levels and assessments out on purpose, and saved progress that resumes on its own is new here.
