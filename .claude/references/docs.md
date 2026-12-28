# Writing a doc

Read this before writing or updating a doc in `~/docs`. `plan.md` keeps where docs live and what a plan carries, and `next-block.md` and `herdr.md` keep how I answer a question.

**I read a doc in about a minute, to learn what I get, how it was solved, and what I owe.** Write it the way you'd explain it to me at my desk, in short paragraphs of connected sentences. Use a list for what I'd scan, compare, or do in order, and make each item a sentence that makes sense alone. Read it through once as me before you hand it over.

**Rewrite it, never add to it**, so it always reads as if written once. One doc got a paragraph for each fix and had 7,000 words above its Details. Nothing is lost by it, since every version is kept at the end of each turn: `git -C ~/docs log -- <task>/plan.md` lists them, and `git -C ~/docs show <commit>:<task>/plan.md` prints one. Never commit there yourself or give it a remote.

**A subject has one doc, and an agent points at one.** The doc outlives the session, and a later one takes it over. Inside Herdr, `hc label "$HC_TERMINAL_ID" tc.plan=<path>` puts it on your card and first on my Docs page while you run. A worker's doc is there before it starts, so fill that one in. A draft, a review, or a picks list for the task goes in it too. Text that has to be a file of its own, like a post I'm approving, goes in the task's folder and is linked from the doc.

## A task's doc

Above `## Details` it has only these parts, in this order, in about 300 words with open questions aside:

1. **The top:** title, verdict, and why I have it, as [The top](#the-top) says, then what I have to answer or do.
2. **`## Where it stands`:** one or two sentences, with up to about five checkboxes when there's a list worth ticking off. My card and my Docs list show its first sentence, so that one says what you're doing now, and the second what's next. Once the work is done, it says what works now and what's untried. Replace it when a step is done, never on a timer, and move what was there to History as one line.
3. **`## How it was solved`:** written once the work is done, in about 150 words. It says what was really wrong or missing, how it was built and why that way over the next best, what was tried and dropped, and how it was tested, with the one number or picture that proves it. Use everyday words and leave the names in the code to Details. Add a small drawing when three or more parts have to fit together. A tiny fix gets two sentences, or none. When later work changes the answer, tell it again as one story.
4. **Worth knowing,** when it has one.

The newest picture goes in the part it proves, and one is enough. A picture I'm meant to judge is there at its full size, and a render is at least 2,560 pixels wide, with both sides of a before and after alike. The third part reads like this:

```markdown
## How it was solved

The list jumped because each picture pushed the rest down as it loaded. Now a picture's size is saved with it, and the list keeps that much room from the start.

Measuring each picture on opening would have worked too, but takes half a second on a long list. Loading them sooner came first and was dropped, since it only made the jump shorter.

With every picture held back three seconds, the list used to move 840 pixels and now moves none.
```

Everything else goes under `## Details` as you write it, not in a tidying round later: Decisions, How it works (with the code's names), Done when, Out of scope, and History, newest first with a line each. **For the next session** goes last, with its files, scripts, commit ids, and what to do in which order, since I never need it.

## The top

- **Title:** what the doc is about in my words, not the task's slug.
- **Verdict line:** `Verdict: good, nothing for you`, with `: with HQ` after it from a worker `hq` started, or `Verdict: needs you: <the one thing>`, so I can stop there. Change it in the same turn that what I owe changes, before any other work, since a doc that says it needs me when it doesn't is a false alarm. While you rework it on my notes, it reads like `Verdict: good, nothing for you: reworking on your notes, a new picture follows`. Once the advice in a research or review doc is acted on, the session that did it writes `Verdict: applied: <what changed because of it>`, which takes it off the unread ones.
- **Why I have it, and what changed.** Each is a paragraph of its own above the first section, since Docs lifts them out. One opens with exactly `**Why you have this:**`, with my ask in my words and when. Once I've read the doc, the other opens with `**What changed:**` and covers everything since then in one to three sentences, with what needs me first and a link to each section it names, like `[the order](#the-order)`.
- **The one action,** in a doc that needs me, comes right under those: a clickable question where a pick settles it, or else the exact step. When the subject is new to me, it goes after the part it rests on instead, and the verdict still names it. Anything I have to type or run goes in a code block of its own, under a line that ends in a colon and says where, like "Paste this into the `nav` session:", because Docs puts a labeled button there. A word or two can stay in a sentence, as "Type `yes` in the `nav` session."
- **Worth knowing,** only when the work taught something I'd use again: a paragraph, right under the TL;DR where a doc has one, that opens with `**Worth knowing:**`, with the lesson in one to three plain sentences, what happened and the principle behind it. It's about design, code, or working with agents, never a restated change.
- **Worth a read,** optional, for a doc I'd enjoy with nothing to do: `**Worth a read:** <why, in one line>` as a paragraph above the first section. Docs keeps it off the page and puts the doc first in the Inbox's "Reads".

## Questions

- Each one is a heading like `## 20. Which font?`, a one-line description, and its options as `- **a. Name.** Recommended: why.`, with the recommended one first.
- Its picture or table goes right above its options, never above the heading or below the options, so I look first and pick second. It carries the options' own letters.
- One about a look that's already live with its pick ends its heading in `(live now)`, exactly so. I can still change it there, and it stops counting as something that needs me.
- One that takes something away says what goes in a line that opens with `**Takes away:**`, above its options. One `g` doesn't cover says "can't be undone" there, as `next-block.md` says.
- **An answered one leaves the top in the turn you read the answer.** It becomes one line with the pick and its why, under a `Settled` heading in Details.

## Other kinds

The part for me is about one screen here too, with the evidence under `## Details`.

- **Research:** the answer by question. Details: what this rests on, and sources. When you learn more, change the answer itself instead of adding a dated part under it.
- **Picks:** a section per choice with its picture, what it adds and what it costs. What I took from elsewhere. Not checked. What gets built first. Details: what each pick rests on.
- **Today:** `~/docs/today/plan.md`, the one place I catch up, so no other doc lists the day. `activity today` writes it, and HQ adds the words with `activity today -`: what's worth trying first, what to do with a few free minutes, and tomorrow, each linked to its task's doc and repeating nothing from it. The retro adds its one tip.
- **Retro and a check by hand:** as the `retro` and `uat` skills lay them out.

**TL;DR:** research or a review past about one screen opens with one of at most 8 lines, and Today always has one of at most 4. It's a list under a bold `**TL;DR**` line, right on its own, with the answer or pick, what I have to do, and each open question with its pick, and no commit ids, paths or file names. When the doc needs me, its first item says what the task is and where it stands, and links the task's doc. A task's doc has none, since Where it stands says it.

## Pictures

Numbers are a live chart. Screens and diagrams are pictures.

**Draw one when I'd otherwise hold three or more parts in my head**, like what talks to what, an order with a wait or a way back, what ran at the same time, or what a change adds and takes away. Two parts, a plain order of steps, or a list stays in words.

- Make it with `node ~/.claude/skills/uat/picture.mjs <spec> <out.png>` and a `draw` panel, never Mermaid or a page of your own. The top of that file shows each kind. On GitHub, use Mermaid.
- It makes one point, which its title says, with about seven boxes at most, a few words on each line, and the path it's about marked `main`.
- It writes a light copy beside the picture, `<name>-light.png`, and Docs shows the one for its theme, so name only the first in the doc. Fix what it warns about, look at both at full size, and put a sentence above it that says what to see. Keep its spec in the doc's folder. To redraw it with the current look, run the same command with that spec and a fresh output name. Old pictures keep their pixels.
- **Each photo or render I look at for itself stands alone at the column's full width**, at least 1,900 pixels wide, with its caption as text under it. A sheet of several is for comparing.
- **Several pictures of one thing are a group**: put their lines right under each other with no empty line between, each with its caption, and Docs shows them in the room of one, to go through left and right. A group hides all but one, so what I compare at a glance, like a question's options, keeps an empty line between or goes on one sheet.
- **Two screenshots of the same size from before and after a change are a pair**, on one line: `![Before: what was wrong](a.png) ![After: what it does now](b.png)`, and Docs lays them over each other with a line I drag.
- **A video is written as a picture is**, `![what it shows](clip.mp4)`. It plays in the doc for up to 60 seconds and without its sound, so keep it to about ten.

## Markdown

- **Bold** opens a list item where a few words help me find it, as the start of its sentence and not a label before a fragment, and marks nothing else.
- *Italics* mark the standing of a claim in passing, like *not checked* or *can't be undone*.
- A quote block holds my words word for word, or the one warning a doc has, opened with a bold label. Two a doc at most.
- Use a table for a grid of exact values: three or more facts about each row, and no cell past two sentences.
- For a live chart put `<!-- chart: line, unit: MB -->` directly above a pipe table. Use `line`, `bar` or `stacked`. The unit is optional. Put labels in the first column and bare numbers in the rest, with an empty cell for a gap. On a bar chart with one series, `, mark: Tue` highlights the row labeled `Tue`. Use the same kind and unit on consecutive tables for a shared scale. Docs can switch back to the table, and the phone PDF keeps it.
- On a line chart, add `, event: 5 = The window ended at install 5` to mark the row labeled `5`, even if its measurement is blank. Add `, limit: Swap threshold` to draw the column named `Swap threshold` as a dashed line. Repeat the limit in every row.
- A heading covers more than a sentence or two and says what its section found. Three levels at most.
- Link a doc, commit or page on its name, and embed a picture as `![what it shows](relative/path.png)`. Its path alone, or `![[name.png]]`, shows as raw text.
- Docs shows these as raw text, so leave them out: `[!NOTE]` callouts, footnotes, fold-out sections, definition lists, and Mermaid.
