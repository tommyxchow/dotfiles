# Writing a doc

Read this before writing or updating a doc in `~/docs`. `plan.md` says where docs live and what a plan carries, `next-block.md` and `herdr-docs.md` how I answer a question, and [pictures.md](pictures.md) how to show a picture, a chart or a video.

**I skim a doc first, for what I got, what to judge and what I owe. Later I come back to find one thing.** So every doc opens with the same half-minute summary, and every heading under it is a name I'd look for.

## The shape

```markdown
# The goal or the result, in my words

Verdict: good, nothing for you

**What changed:** The cards got wider, in [How wide a card is](#how-wide-a-card-is).

## Where it stands

Home draws twelve agents 14% faster, live since 5am on Windows. A Mac is untried.

**Why you have this:** On December 26 you said Home "feels slow with lots of agents".

Look at the gap under each card, which used to jump:

![Before: Home with twelve agents. The gap under each card jumps as a card opens.](before.png) ![After: The same page and the same press. The gap keeps its size.](after.png)

## 20. Which font for the numbers?

## How it was solved

## How wide a card is

## What the review caught

## For the next session
```

- **The verdict** says who owes what: `good, nothing for you`, with `: with HQ` after it from a worker `hq` started, or `needs you: <the one thing>`. Change it in the same turn that changes, before any other work. While you rework one on my notes, it's `good, nothing for you: reworking on your notes`.
- **Where it stands is always the first section, and Docs draws its opening as the summary, without the heading.** Its first sentence is the result, and it's drawn large: what works now and whether it's live, in under 25 words, with no day in front. The biggest thing not tried comes next, then at most three short points, for what I'd act on. My card and Docs list show the first one under the title and nothing else, so both make sense there to someone who hasn't read the code: name no file, function or commit, and call no doc "Plan". While you work it says what you're doing. Replace it when a step is done.
- **Why I have it** is one short line under that, in a few of my own words with the date.
- **What I should judge comes next**: the newest picture or pair, under a line that says where to look. Older ones go in a named section.
- **Open questions** follow, in the shape below. A step only I can do, when it isn't a question, is a paragraph of its own right under why I have it, since the verdict's button comes from it.
- **How it was solved** comes once the work is done, in about 80 words: what was really wrong, why this way over the next best, and the one number that proves it. A tiny fix leaves it out. A lesson I'd use again ends it, opening with `**Worth knowing:**`: what happened and the principle behind it.
- **What changed** is one sentence, only for a doc I've read: what I can now do or see, with a link to where. Docs lists each one, and each new result, with its time under the result, so never keep an older one or write a dated note.

**All of that is 150 to 200 words, open questions aside.** Then:

- **A long doc has three to five main sections, each with a few subheadings.** Name them by what I'd come back to find, like "Which model to use" or "What the review caught", and never collect them under one Details. A short job keeps a plain `## Details`.
- **A heading says the finding, its key words first**: "Its own review missed things", not "Review". A question is only for a choice I answer. Keep a heading's name when you rewrite under it, since links and my place go by it.
- **For the next session goes last**: files, commits, scripts and what to do in which order.

## Keeping it true

- **Rewrite it, never add to it**, so it reads as if written once. Take out finished steps, answered questions and what a newer line replaced. Each turn's end keeps a version: `git -C ~/docs log -- <task>/plan.md`. Never commit there or give it a remote.
- **One question, one doc, and each fact has one home that others link to.** A doc that starts to answer a second question gives it a doc of its own. One that was replaced gets `Verdict: applied: replaced by [its title](../other/plan.md)`, and research I acted on `Verdict: applied: <what changed because of it>`.
- **Tell me once when a doc I asked for is ready**: it goes to Unread as `herdr-docs.md` says, and the chat message, HQ's for a worker, names it by title. Routine edits stay quiet.
- **Before you hand it over, read it as me, then run `node ~/.claude/skills/uat/picture.mjs --check <doc.md>`** and fix what it lists, without telling me.

## Exact words Docs reads

- `Verdict:` right under the title, and `needs you` in it only when I owe something.
- `**What changed:**` as a paragraph of its own above the first section, and `**Why you have this:**` there or under `## Where it stands`.
- `**Worth a read:** <why, in one line>` above the first section, for a doc I'd enjoy with nothing to do. It shows only in the Inbox's "Reads".
- `<!-- cover: house.jpg -->` puts that picture of the doc over its title. Without it the first photo goes there, never a screenshot.
- `**TL;DR**` on a line of its own, right over its list.
- Mark a Markdown draft's code block `md` or `markdown` to preview it. Leave a prompt to paste unmarked.
- A line that ends in a colon and says where, like "Paste this into the `nav` session:", over a code block with what I type or run. Docs puts a button there. A word or two can stay in a sentence, as "Type `yes` in the `nav` session."

**A question** is a heading like `## 20. Which font?`, a one-line description, and its options as `- **a. Name.** Recommended: why.`, with the recommended one first.

- Its picture or table goes right above the options and carries their letters.
- `(live now)` ends the heading of one whose pick is already live, so it stops counting as something that needs me.
- `**Takes away:**` opens a line above the options when the pick removes something. "Can't be undone" goes there for one `g` doesn't cover.
- An answered one leaves in the turn you read the answer. Its pick and why go where that subject is told.

## Other kinds

- **Research and reviews** open with a TL;DR in place of Where it stands, drawn as the same summary: the answer as its first point, at most three more, then why I have it. Then a section for each question, with its sources.
- **Picks**: a section for each choice with its picture, what it adds and what it costs, then what wasn't checked.
- **Today** is the one place I catch up, so no other doc lists the day. It writes itself from the log, only from whole sentences written for it that make sense with nothing around them: `activity ask <number> live "<what I can now do>"`, or `activity add shipped "<the same>"` for work I didn't ask for. A close's first line never gets there, and what has no such sentence stays in Activity. `activity today --help` says what HQ adds.
- **A retro and a check by hand** are laid out in the `retro` and `uat` skills.
- **Text that has to be a file of its own**, like a post I'm approving, goes in the task's folder with a link from the doc.

## How it reads

- Write it the way you'd explain it at my desk, with prose for the why. A list is for steps or things to scan, each item clear alone. A table is for what's compared, with three or more facts a row and no cell past two sentences. Numbers whose shape is the point, like a trend or a spike, are a live chart: one comment line over the table (`pictures.md`).
- **Bold** opens a list item where a few words help me find it. *Italics* mark a claim's standing, like *not checked*. A quote block holds my words or the one warning a doc has.
- Three levels of headings at most. Link a doc, commit or page on its name.
- Docs shows these as raw text, so leave them out: `[!NOTE]` callouts, footnotes, fold-out sections, definition lists, and Mermaid.
