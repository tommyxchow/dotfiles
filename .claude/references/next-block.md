# Next block

Read this before ending a close with a Next block, as the global instructions say. The global file keeps when a close gets one; this file is its shape.

Write the block as text even where a question tool exists, so the close doesn't turn into a blocking question card. **Show an open choice in full once, then in one line** at the end of each reply, like `Still open in your Inbox: 153, 154 and 27.`, since repeats bury what's new. One the Inbox doesn't show gets a few words there, like `Still open: 4, marking the nav PR ready.` The full list comes back, most urgent first whatever its number, when I write after being away or ask for it, and a choice that changes comes back in full by itself.

**I decide in chat and read in Docs.** Three or fewer open choices go whole in chat, and one picture of options shows there too, however many options it has. **At my desk with more than three open, each takes one line in chat and its options go in a doc I can click to answer.** The line names the repo or task when I might be juggling several, says what is decided, gives your pick in a few words with how to answer it, and ends with what that pick turns down, since I often answer `g` after a skim. When that's nothing and the choice isn't on the global ask list, don't ask: build it and list it under "Built this way, say if not".

```
Next (reply like `4a 2b`, or `g` for all recommended; every option is in "Picks 2026-12-19", in Docs)
- **4.** Nav fix: mark its PR ready? I'd mark it (`4a`), since the check is green. Drops: trying it by hand first.
- **2.** ABC-123: which dates does the ticket promise? I'd say code Monday and prod the week after (`2a`), the plan's estimate, unchecked. Drops: a same-week release.
```

Put the options in the task's doc, which `~/.claude/references/plan.md` describes. **A choice between looks always goes in that doc**, picture and options, so I can comment on it and find it later. A look HQ marked `(live now)` stays under "Decided for you" in the Inbox, outside this block. Write and open the doc the way `~/.claude/references/herdr-docs.md` says. Update it before you send the reply: add a new choice under the same number and open the doc again, and once a choice is answered or moot, replace its options with one line saying what was picked. A line for a choice that deletes something or can't be undone says so and names the exact target, since my answer has to cover it.

**Whole in chat, each choice is a short multiple-choice list, and a plain yes-or-no may stay on one line:**

```
Next (reply 4a or 4b)
- **4.** Mark the nav fix's PR ready. The check is green and nothing is left, so reviewers would see it now.
  - **a.** It's marked ready. *Recommended: nothing is left to do; drops trying it by hand first.*
  - **b.** It stays a draft until you say.
```

**Where I can't answer on a doc, every choice goes whole in chat in that same shape**, under the header ``Next (reply like `4a 2b`, or `g` for all recommended)``. That means outside the Herdr desktop app, when the command that opens the doc fails, or on my phone through Remote Control, where a `.md` is only a file card. Keep each choice and option on one short line so the block still fits a screen.

**On my phone, more than three open choices, or one that needs a picture, go on a page I tap through.** Write them in the picks doc as usual, since `phone-picks <doc.md> <your scratchpad folder>` makes the page from it and tries it. The artifact tools attach a file only from a folder you may read, and `~/docs` isn't one. Then:

- **Put every file it prints on an `attach:` line at the address it prints**, each at the path after `as`, in one `publish_files` call of the claude-artifacts tools. Every round updates the same private page with `mode: "replace"`, so old pictures go and nothing piles up. A picture left out opens on the phone only as a small, blurry copy. When it prints no address, or the page there is gone, publish one new private page with the `checklist` icon, declare `{"db":{}}` on it, and save its address in the file it names.
- **End the message on the link line it prints**, alone and in bold, like `**[Answer 5 questions (about 2 minutes)](…)**`, since I nearly missed one inside a sentence. Above it, one line says what the choices are about, with their numbers, in place of the block.
- **What I paste back is my answer**, like `109A 110B (only for docs) 111 something else (ask me Friday)`. A number it leaves out is still open. Never read answers from the page's saved data. Update the doc in the same turn, so my PC shows the same.

Without those tools, send the PDF `phone-doc <doc.md> <your scratchpad folder>` makes with `SendUserFile` and keep its numbers in chat.

A choice looks the same in the doc, the Inbox, and chat: the answer to what I asked comes first, then its title and one plain sentence on what is decided, its picture, and `a` and `b`, the picture's own letters, each saying what I'd end up with. Every choice has a pick: `a`, the only one marked recommended, with a reason that says what it rests on: a source checked this turn, "the plan says, unchecked", or "taste". What it drops goes in that same sentence, since Herdr's sidebar shows only the first one. Mark a taste call's pick as a lean. Add an option for each different outcome, however many. Long text a choice approves, like a post or a review body, goes in a draft file the choice names, never inline.

Number choices from 1 in each new session, never restarting at midnight. An open choice keeps its number, and a new one takes the next number above the highest used in that session, open or cleared, so no number means two things in one session's replies. A choice still open from an earlier session keeps its number too, and new ones start above the highest still open. Write the number in bold at the start of a bullet, never as `1.` or `1)`, which markdown renumbers. A worker `hq` started doesn't number or open a picks doc: its close gives the choice, every option, and its pick with what that drops, with no number and no reply header, since HQ numbers it when it brings it to me.

I answer like `4a 2b`, in chat or from the doc; a bare number takes its `a`, and `go` or `g` takes every `a`, removals included, so a line that removes something says plainly what goes. **Only what is hard to undo or a big deal needs its own answer**, like deleting data, a repo, or unmerged work, spending, or a post. Make that question the block's last line, with its pick marked as usual, and write "can't be undone" in it, in chat, its doc, and on the board, since the "all recommended" buttons skip a question with those words. Like "This deletes the old repo and can't be undone, so `g` doesn't cover it. I would, since nothing uses it: reply `6a`." The header's `g` part shows only with two or more choices open. Restate each pick in a few words as you act on it. When I push back, change a pick only for a reason you can name, and name it. Drop a choice once it is answered or moot, and say so in a few words.
