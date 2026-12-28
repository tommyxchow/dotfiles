# Questions, answers and what you type

The Inbox, what needs you, sending to a session, and keeping every word you type. A page of [Herdr's guide](../../docs/herdr-ui.md).

## What needs you

- **Which questions need me is `answers().waiting` in `tc-side/inbox.js`**, and every count, notice and dot follows it. It leaves out what's live
  already and what's set aside (`shared/at-rest.js`). The walk through the rest is plain data in `shared/tour.js`: the Docs page keeps where
  it is, and the sidebar still keeps and sends every answer. `herdr-app do tc-docs.tour` starts it.
- **The Inbox opens with a heading like Agents' and Activity's** (Tommy, 12/27: "maybe it's because it's the only one without like the heading section"): its icon, its name and,
  while something needs you, the red dot and the count. With nothing, a check is at its right end and "Nothing needs you" is what you read on resting there, since beside
  the name those words read as one more row. The lines under it are of one kind, a name and then its count, like "Picks being worked on 2", "Decided 20" and "Reads 2".
- **A question you answered has two lines, the question and one quiet fact** (Tommy, 12/27, on "You picked", the pick, a dot and "Built and tested" in one line: "a lot going on, a lot of
  color changes"): your pick, or once it's over what came of it. The mark says it's being worked on, and the rest is on resting there. On Home the two are
  side by side, and all picks start on one line. A line of several has no mark: its words say it.
- **What waits on nobody is under one line each, all of which fold**: your picks, what you set aside, and Decided. A closed one still has
  everything in it: `opensPast` and `asides` in `inbox.js` only say what's drawn, a link to one opens its line first, and an answer that waits
  for its Send is never folded away.
- **Decided is one section, yours and what was decided for you.** What's live already (`ask.live`) comes first, since it can still be changed, and
  each says "Decided for you" in its second line. It's under the Inbox with a heading of its own, so it stays when the Inbox folds. Both kinds
  go through one `underLines` in `pastRows`, so it opens as one block. Kept in the Inbox's
  own list, which has a height limit, opening it scrolled everything over it up in steps (12/26).
- **What needs you, when a session has stopped**: a session of yours whose last words are a question (`lastAsk` in `shared/last-words.js`), but never HQ or
  what it started, since HQ reads those, and never one whose question is in a doc or on HQ's board already. One at its usage limit waits instead
  (`isLimited` in `shared/waiting.js`), and any other error needs you.
- **A question's picture in the Inbox is the one right above its choices in its doc**, or the first among them. `pictureOf` in `tc-docs/questions.js`
  finds it and `tc-side/ask-picture.js` draws the small one. The big one is `tc-docs` itself with `part: "picture"`, in a window that
  `shared/ask-picture.js` opens over the page only, so the question's choices stay in reach beside it.
  Home shows the same one over the choices (`tc-docs/question-pictures.js`), or each choice's own under it. What both share, the copies and
  when to read again, is `shared/ask-copies.js`. Each has a folder of its own in Herdr's, since a copier starts by emptying its folder.

## Sending

- **Anything sent to a session goes through `deliver` in `shared/deliver.js`, and looks sent from the press.** Herdr's own `hc()` stops after 30
  seconds, and herdr-core holds a message for up to a minute after the last key in that session, so a Send of its own would fail there.
  It goes by keys, so a box emptied with Esc or Ctrl+W still counts as a draft. `deliver` looks in the box first, holds what a draft is in the way of
  itself, and frees a box that's really empty. Only `isHeld` says a draft holds a send: `isLate` is time alone, and a slow computer is late too, so it says "on its way" and never asks for anything.
  What's kept says sent only once it has arrived, so a reload never takes one for gone. While it goes, its mark in `tc.docs.answers` is all that knows of it,
  so a Send leaves its own with `marks` in `shared/doc-answers.js`, which first says of one nobody could look up that it may have arrived (`endsCut`).
  Written over without that, it went a second time (12/26). What's drawn asks `goingSince` in
  `shared/doc-answers.js` (Docs), `shown` in `tc-side/answering.js` (the Inbox) or `goes` on a comment (Changes) too.
  **It takes `{ address, chat }`, with `chat` from `chatAt(address)` asked in the press itself.** An address outlives its agent: another one can
  start in that terminal, and `/clear` begins another chat, while words wait for a draft, for their turn or for a reload (2026-12-25). So it looks who's there
  right before it types, and with another chat there it throws and the words stay with you. `/clear` is seen only in Claude Code on this computer;
  for any other agent or machine it's the program that counts. Keep `chat` beside any address that's sent to later.
- **A Send goes with what's on screen**, never with what's kept by then: each place notes what it last drew (`onScreen` in `inbox.js`, `barSaid` in `tc-docs/answers.js`, `drew` in `tc-docs/home-words.js`), since another page or the doc can change an answer between a draw and a press. A new place with a Send does the same.
- **Any line that says an answer waits for your draft ends with `bothButton`** from `shared/deliver.js`, which only a press sends.

## Boxes and Undo

- **Every place where you answer with a button has the box for your own words under them**, a question's choices and a request's "I've done it" alike: `wordsBox` in `shared/own-words.js`, never one of its own. A request's note is in `shared/request-notes.js`, the only place that has those words: a press is one record there, written before anything else, and nothing leaves this PC until its Undo is over. Only then does `Settled` in `shared/asked-settled.js` save it, so an Undo takes away that one record and never has a save to take back. Keep it that way: saving first and undoing after let words go that were taken back. A save goes by the press's own id (`activity ask … --press`), which the log takes once, so one that was cut off is simply done again. What goes with "Not now" is told to whoever asked and is never in the log. Of a question the sidebar owns the draft, since only it can keep one with HQ's board, follow a question HQ rewords, and send, so any other page goes through `HomeWords` in `tc-docs/home-words.js`, and there's one draft everywhere.
- **Every press that starts something can be taken back where it was made**: before it's sent, with a button that says what you get, like "Keep it as it is" under an answer you're changing, and after, with an Undo that stays as long as `shared/undo-time.js` says, longer while the pointer is on it. An answer you're changing is still answered, so nothing counts it as needing you (`stands` in `answering.js`), and words you typed and then dropped are a press away the next time you change it, never back by themselves, where a Send for all would take them.
- **A box and its words are one thing, and one step takes them out**: `closeBoxes` in `shared/one-box.js`. Whatever sends or drops words calls it first, before anything waits or draws. It has each box for that question or request, in every panel, hand its words over and be gone, so a key that was still on its way to it goes nowhere. Emptying the box at the next draw, as it was until 12/25, let one more key bring dropped words back.
- **A box someone types in keeps its words and the keyboard when its mod is reloaded**, through `shared/keep-typing.js`. Herdr starts a mod over whenever one of its files is saved, so without it an install takes both away mid-word. A new box calls `on` and `off` with its focus and blur, as the ones in `tc-search` do. What `on` is given is called before a reload takes the box, and it keeps the words first, or says false where the box was closed since. A mod that hands over `keeps` hears of each word typed until its own box is back, as Docs does for a comment, so none of it is only in the stand-in. The name in `tc-ask` doesn't: it's open for seconds, and starts with the old name again.
- **Words the sidebar can't take yet are written down first, in one place**: `shared/written-down.js`, which a restart keeps. Those are what's typed on Home or on a question's own page, since the sidebar can be starting over just then, and what's typed in the Inbox while the answer before it is on its way. The sidebar takes each as soon as it can and takes it off there only once all of it is kept. Herdr can stop that anywhere, so whoever looks next does all of it again, which has to give the same: what the words make with what's there is put in the entry first (`becomes`), and nothing remembers how far it came. What's replaced goes in the same save as what replaces it, or it would be up as unsent (`track` in `answering.js`), and `test/stopped-saves.test.mjs` stops each save, once and four times in a row, with a restart at the end. Don't go by what's only in memory for how far a save came: an entry written over says in `tried` what it had been, since that can be kept already. Whatever drops an answer drops what's written down for it too, by `offList`, which first says to Home that it's been heard. An entry is written over only by the box that wrote it, so a second window or another copy of Home adds its own beside it. Until 12/26 the first were only told to the sidebar and the second were only in their box, and closing Herdr lost both. What you've typed since you last stopped for half a second is still only in its box.
- **A comment's draft is where its words are written down**, `drafts` in `tc.docs.comments`, and what a box has is put together with that and never over it (`saysNow` in `tc-docs/comment-store.js`): two panes can have one comment open. `had` is what a box last had of it, so only what was typed since is added.
- **Words you type are tested in any order of events**, since each way they got lost was an order nobody had thought of: a key between a press and the next draw, an update partway, a save that times out. `herdr-app/test/any-order.mjs` is a window with its own clock and `Words`, which keeps the books, and `test/any-order.test.mjs` does things at random to the real sidebar and Home (`your-words.mjs`), as `comments-any-order.test.mjs` does to two pages of Docs (`your-comments.mjs`), with `last-comment.test.mjs` for its worst moments one at a time. `SEED=<n> WORD=w7` does one again and says after each step where that word is, and `RUNS=500` does more. `test/any-order-board.test.mjs` does the same with your requests as a board. `STOPS=0.05` has Herdr stop one save in twenty partway, as on a busy computer, and `WINDOWS=2` opens a second window, where about 1 round in 30 still loses words (`TWO_START_ALIKE` in `last-key.test.mjs`). `test/every-press.mjs` finds each button beside your words by itself and presses it with keys around it, so a new one that doesn't close its box fails. `test/last-key.test.mjs` does the worst moments seen so far one at a time, like Herdr closing right after a key. A new place to type words gets both.
