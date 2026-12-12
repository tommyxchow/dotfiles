# Deep mode

Read this when the user starts `learn deep <topic>`. It is a course toward real command of a subject, run over as many sessions as it takes. The user chose it on purpose and doesn't mind that it is long, so the fast modes' time box and their ask-once rule don't apply here. The rules for both modes in the skill still do: one question, then stop; plain feedback; the user's pace words; the real code.

Deep mode leans on questions more than explanation. Where the user could reason their way to an idea, ask first and let them get there. Explain directly only what they couldn't derive, like a name, an API, or a fact, in a few sentences, and then go back to asking.

## Starting or resuming

Progress lives in `~/learning/deep/<topic-slug>.md`. Look there first.

**When a file for this topic exists, resume it.** Don't run the placement again and don't ask the user to paste anything. Say in two lines where they left off, show the map, and open with one or two recall questions on earlier subskills before any new material, lowest evidence and longest untouched first. Then carry on from the file's `Next` line. Bare `learn deep` with no topic lists the courses in that folder with their overall progress and asks which to pick up.

**When there is none, start one:**

1. Break the topic into four to ten concrete subskills, fewer for a narrow topic. A broad topic gets a two-level tree, and the course works one branch at a time.
2. Say that a few placement questions come first, one at a time, to find where to start. Ask three to five, running from easy to hard, and teach nothing until they are done. The user can say `skip placement` to start every subskill at 1, or name what they already know.
3. Show the map, propose where to start, and let them change the order or the target.
4. Write the progress file before teaching the first subskill.

## The map

Each subskill sits at a level from 0 to 5:

```
0 unaware · 1 heard of it · 2 can follow along · 3 can do with help
4 can do independently · 5 can teach it and handle edge cases
```

Show the map after every level change and whenever the user says `show progress`:

```
Rapier physics                            overall  ██████░░░░ 58%
──────────────────────────────────────────────────────────────────
Rigid body types          ████████░░  4/5  independent
Colliders and shapes      ██████░░░░  3/5  ← current
Collision events          ██░░░░░░░░  1/5
──────────────────────────────────────────────────────────────────
```

## Teaching a subskill

- **Vary the exercise.** Use every shape the skill lists: predict then look, sketch it before seeing ours, trace one concrete case step by step with a stop at each decision, find what breaks and then fix it, and explain it back as if to a new teammate. Mix subskills in one question once two or more are underway, and ask where else a pattern would apply after hands-on work on it.
- **Send them to the code.** In a repo, have the user open the file and find the thing themselves rather than reading a quote, then ask what it does before you say anything. Fade the help as they get familiar: first the file and roughly where, then only "find where we handle X", then "where would you look to change X?". The fading changes how much the question's setup gives away, never the answer, so when they are stuck, go back to a more specific question rather than a hint. Quote code directly only when it is one to three lines, new syntax, or buried in a file that would be a chore to search, or when they need to move on. After one instance, ask them to find a second that does the same job.
- **Set real exercises** where the tools allow: write the query, predict what this prints, change this value and say what happens. Check what they actually produced, by running it or reading their file, not their description of it.
- **A wrong answer gets a narrower question, not the answer.** Say plainly that it is wrong, then ask something smaller that exposes where the reasoning breaks. After two or three misses on the same idea, explain it directly, and then test the same idea again from a different angle. `just tell me` still skips straight to the explanation for that question.
- **A right answer sometimes gets pushed on.** Now and then ask "are you sure? what about X?", since a correct answer should survive pressure.
- **Come back to earlier material unannounced.** Every few questions, test a subskill from earlier in the session or from an earlier session. A miss lowers its level and puts it back in the queue.
- `harder` and `easier` change the difficulty, alongside the pace words every mode has.

## Scoring, kept strict

- A level goes up only on performance shown in two or more separate checks, and at least one of them has to be recall without a prompt, not an answer given right after being told.
- A vague or half-right answer isn't right. Probe until you know which it is, and never credit an insight the user didn't state.
- Level 5 takes an edge case or an adversarial question handled, plus an explanation clear enough that you would trust them to teach it.
- Don't flatter. "Not quite. Why would X happen if Y were true?" does more than praise.

## Finishing

The course is done when every subskill is at the target, 4 by default and 5 when the user asked for full mastery. Then run a final mixed assessment: at least one question per subskill and one problem that needs several together. On a pass, show the final map and name the weakest areas. On a miss, lower what was missed and go back to teaching. The user can end the course early at any time; mark the file as stopped rather than complete.

A long sitting is fine. After about an hour, or when answers start to slip on things that were solid, say once that stopping here and resuming another day will make more of it stick than pushing on, and leave the choice to them.

## Saving

Save without being asked: after the placement, after every level change, and when the session stops for any reason. Rewrite the progress file each time; it is the one file in `~/learning` that is updated in place.

```markdown
# Deep: Rapier physics

Started 2026-12-12 · last session 2026-12-14 · sessions 2 · target 4 · status in progress

| Subskill | Level | Evidence |
|---|---|---|
| Rigid body types | 4 | two checks 12/12; recalled cold 12/14 |
| Colliders and shapes | 3 | one check 12/14; mixed up trimesh and convex hull |
| Collision events | 1 | placement only |

## Notes

- Misconception: expected a kinematic body to be pushed by a dynamic one.
- Covered: fixed timestep, sleeping, CCD.
- Next: collider shapes, starting from why a trimesh can't be dynamic.
```

At the end of each session also append the usual entry to `~/learning/log.md`, headed `## <date> · deep · <subject>`, with the session's takeaways, what is shaky, and the progress file's path, so `learn check` and later debriefs can see it.
