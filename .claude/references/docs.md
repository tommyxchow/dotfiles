# Writing a doc

Read this before writing or updating a doc in `~/docs`. `plan.md` keeps where docs live and what a plan carries, and `next-block.md` and `herdr.md` keep how I answer a question. This file holds a doc's order and its Markdown.

**A draft, a review, or a picks list for a task goes in that task's doc.** Text that has to be a file of its own, like a post I'm approving, goes in the task's folder and is linked from its doc. I won't go back to a loose one.

**Older versions are kept**, saved at the end of each turn. For what a doc said before, `git -C ~/docs log -- <task>/plan.md` lists its versions, and `git -C ~/docs show <commit>:<task>/plan.md` prints one. Never commit there yourself or give it a remote.

**Write a doc the way you'd explain it to me at my desk.** Short paragraphs of connected sentences carry the story: what this is, what happened, and why it matters. Use a list for what I'd scan, compare, or do in order, like options, steps, or parallel facts, and make each item a sentence that makes sense alone. Before you open it, read it through once: where it sounds like a log or a row of labels, write it as sentences. When a doc grows through the day, rewrite the page so it reads as if written once, and never add a dated line for each change outside a plan's History.

**An agent has one doc, and its top is live.** A doc belongs to its subject and outlives the session: a later one takes the same doc over. Each session points at exactly one, with `hc label "$HC_TERMINAL_ID" tc.plan=<path>` inside Herdr, which puts it on the session's card and first on my Docs page while it runs. A worker's doc is there before it starts, so fill that one in. When a step is done, never on a timer, rewrite the first sentence under `## Where it stands` to say what you're doing now, and what's next in a second one; the card and the list show those words. A small task needs nothing more than that.

**Above Details, a task's doc holds only** the title, the verdict, why I have it or what changed, Where it stands, the newest picture, and what I still have to answer, plus Worth knowing or Worth a read when it has one. Everything else goes under `## Details` as you write it, not in a tidying round later. TL;DR is for research, a review, a retro and Today, since in a task's doc it says what Where it stands says.

## The top, in this order

- **Title:** what the doc is about in my words, not the task's slug.
- **Verdict line**, like `Verdict: good, nothing for you` or `Verdict: needs you: <the one thing>`, so I can stop there. Change it in the same turn that what I owe changes, before any other work: when I answer, when my new notes send you back to rework what the doc asked me to look at, when the ask goes moot, or when a new one opens. A doc that says it needs me while you are still changing the thing is a false alarm on my Docs homepage; while reworking it reads like `Verdict: good, nothing for you: reworking on your notes, a new picture follows`, and from a worker `hq` started, `with HQ` after the colon. Once the advice in a research or review doc is acted on, its verdict becomes `Verdict: applied: <what changed because of it>`, which takes it off the unread ones there; the session that applies it makes that change.
- **Why I have it, and what changed.** Docs lifts these two out of the page and shows one at the top, so each is a paragraph of its own above the first section, opening with exactly `**Why you have this:**`, with my ask in my words and when, or, once I've read it, `**What changed:**`. That one covers everything since then in one to three sentences, puts what needs me first, and links each section it names, like `[the order](#the-order)`.
- **The one action.** A doc that needs me puts the one thing to do right under those lines, as an action I can take without reading on: a clickable question with the recommended option first where a pick settles it, or else the exact step. When the subject is new to me, like a review I haven't read, the question goes after the TL;DR and the part it rests on instead, like right after the draft it approves, and the verdict line still names it at the top. Anything I have to type or run goes in a code block of its own, right under a line that ends in a colon and says where, like "Paste this into the `nav` session:" or "Run this:", because Docs puts a button there that opens that session with the words typed in, or copies them. The button has its own short label, like "Go to session", so never write one. A word or two can stay in one sentence, as "Type `yes` in the `nav` session." One action leads; other choices and the detail follow for when I read the whole doc.
- **TL;DR:** in research, a review or a retro past about one screen, at most 8 lines, and always in Today, at most 4, readable in 30 seconds and right on its own: the answer or pick, what I have to do, and each open question in one line with its pick. The evidence follows below, never in a second doc, since two copies drift. It's a list under a bold `**TL;DR**` line, never a paragraph, with no commit ids, paths or file names. In a doc that needs me, its first item says what the task is and where it stands, and links the task's plan when it has one, since I come to it from another task and may not remember this one.
- **Worth knowing,** only when the work taught something I'd use again: a paragraph that opens with `**Worth knowing:**`, right under the TL;DR and never in it, with the lesson in one to three plain sentences, what happened and the principle behind it. It's about design, code, or working with agents, never a restated change.
- **Worth a read,** optional, for a doc I'd enjoy with nothing to do: `**Worth a read:** <why, in one line>` as a paragraph of its own above the first section. Docs keeps it off the page, and it puts the doc first in the Inbox's "Reads".
- **One picture,** when the doc is about how something looks or works, as [Pictures](#pictures) says.
- **Other questions.** Each one is a heading like `## 20. Which font?` with a one-line description and its options under it as `- **a. Name.** Recommended: why.`, as `herdr.md` says. One about a look that's already live with its pick, so nothing waits on my answer, ends its heading in `(live now)`, exactly so: I can still change it there, and it stops counting as something that needs me. An answered one shrinks to one line with the pick and its why, as does an earlier ask that's finished, and moves into Details, under one `Settled` heading, in the order it was decided.
- A picture or table that a question depends on goes inside that question: under its heading and its one-line description, right above the options, never above the heading or below the options, so I look first and pick second. The options carry the picture's own letters.
- A question that takes something away says what goes in a line that opens with `**Takes away:**`, above its options, and marks its pick as usual. One `g` doesn't cover says "can't be undone" there, as `next-block.md` says.

## The body, by kind

**The part for me fits on about one screen in every kind of doc**, open questions aside. The evidence, and what the next session needs, go below it under one `## Details` heading in the same file.

These are the parts in their order, not a call for bullets. Leave out a section with nothing to say, and add one the doc needs.

- **A task's doc:** Where it stands, in one or two sentences, with up to about five checkboxes under it when there's a list worth ticking off. Once the work is done it says what works now and what's untried. Details: Decisions, How it works, Done when, Out of scope, For the next session (files, scripts, commit ids) and History, newest first.
- **Picks:** a section per choice with its picture, what it adds and what it costs. What I took from elsewhere. Not checked. What gets built first. Details: what each pick rests on.
- **Research:** the answer by question. Details: what this rests on, and sources.
- **Today:** `~/docs/today/plan.md`, the one place I catch up, so no other doc lists the day. `activity today` writes it and fills in what waits, runs and went live. HQ adds the words with `activity today -`: what's worth trying first, what to do with a few free minutes, and tomorrow, each linked to its task's doc and repeating nothing from it.
- **Retro:** as the `retro` skill lays it out.

## Pictures

**Draw one when I'd otherwise hold three or more parts in my head**: what talks to what, an order with a wait or a way back, what ran at the same time, or what a change adds and takes away. Two parts, a plain order of steps, or a list stays in words.

- Make it with `node ~/.claude/skills/uat/picture.mjs <spec> <out.png>` and a `draw` panel, never Mermaid or a page of your own. The top of that file shows each kind: boxes and lines for how something is built or a flow, a sequence for who says what to whom, a timeline to scale, and the same boxes under Before and After for a change.
- It writes a light copy beside the picture, `<name>-light.png`, and Docs shows the one for its theme. So name only the first in the doc, and look at both.
- It makes one point, and its title says that point. Keep it to about seven boxes with a few words on each line, and mark the one path it's about `main`.
- Fix what it warns about, look at it at full size, and put a sentence above it that says what to see. Keep its spec beside it in the doc's folder, so it's redrawn when the facts change.
- On GitHub, where Mermaid draws, use Mermaid.
- **Each photo, render, or other picture I look at for itself stands alone at the column's full width**, at least 1,900 pixels wide so it's sharp in my widest pane, with its caption as text under it. Never put several small ones on one sheet, since I can't see them there: a sheet is for comparing.
- **Several pictures of one thing are a group**, like one room from four sides: put their lines right under each other with no empty line between, each with its own caption, and Docs shows them in the room of one, to go through left and right. A group hides all but one, so what I compare at a glance, like a question's options, keeps an empty line between, or goes on one sheet.
- **Two screenshots of the same size from before and after a change are a pair**, on one line: `![Before: what was wrong](a.png) ![After: what it does now](b.png)`, and Docs lays them over each other with a line I drag.
- **A video is written as a picture is**, `![what it shows](clip.mp4)`, alone or in a group. An mp4, m4v, mov, webm or mkv of up to 60 seconds plays in the doc, without its sound and at up to 1,280 pixels wide, so keep one to about ten seconds and say in its caption when the sound matters. A longer one opens in the computer's own player, and the phone PDF has only its first frame.

## Markdown

- **Bold** opens a list item where a few words help me find it, as the start of its sentence and not a label before a fragment, and marks nothing else.
- *Italics* mark the standing of a claim in passing, like *not checked* or *can't be undone*, and a word used as a word.
- A quote block holds my words word for word, or the one warning a doc has, opened with a bold label. Two a doc at most.
- Checkboxes for what is done or left. A numbered list only for steps in order or items I'll name by number.
- A table only for a grid: three or more facts about each row, and no cell past two sentences. Otherwise a list.
- A heading covers more than a sentence or two and says what its section found. Three levels at most.
- Link a doc, commit or page on its name, and embed a picture as `![what it shows](relative/path.png)`. Its path alone, or `![[name.png]]`, shows as raw text.
- Docs shows these as raw text, so leave them out: `[!NOTE]` callouts, footnotes, fold-out sections, definition lists, and Mermaid, which [Pictures](#pictures) replaces.
