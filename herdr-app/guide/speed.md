# What a drawing costs

Herdr's limits on a draw, a press and a timer, and who is drawn when something changes. A page of [Herdr's guide](../../docs/herdr-ui.md).

## The limits

- **A computer at 100% is a normal day here**, with agents running, and the window stays smooth then too. So a busy PC is never the reason to leave a slow draw, and "Timing it" below says how to time one.
- **Herdr stops a draw that runs too long.** The page then shows "This view could not be
  re-rendered", while `herdr-app status` still lists no errors, so read the photo. Herdr's
  script engine is far slower than Node, so time heavy work in the window, and do work over
  every doc or file once, not on each draw. Herdr also copies a shared value whole each time
  `shared()` is called, so work that asks for one again for each doc or piece goes inside `oneRead` from
  `shared/one-read.js`. `terminals()`, `panes()`, `agents()` and `spaces()` copy a whole list as well, so what a draw asks comes
  from that file too, which asks Herdr once a draw. The limit is about 50ms, and a busy computer uses some of it. A view draws
  inside `this.motion.drawing(cx, …)`, which reads that way and tries a draw that was cut off again,
  and a long page draws its pieces through `Pieces` in `shared/page.js`. That stops by the clock,
  so a page that only notes what `Pieces` picks and draws it after sets `most`, or its first draw takes everything. A headline
  from Activity's log is worked out as the log is read (`ready` in `shared/gist.js`), and a draw only looks it up (`glance`). Nothing in a cut-off draw runs
  after it, a `finally` included.
- **Herdr lays out all a mod drew again for each step of a scroll**, so a long page costs by how much it
  draws, not by how much shows. `Pieces` draws what's on screen and half a screen past it, with one empty space for the rest on each
  side, and measures the rest a few at a time, out of sight, while the page holds still. Docs does that in a view of its own
  (`apart`, `shared/unseen.js`), since measuring in the page's draw drew the whole screen again at each step, and on a full PC each of those was
  cut off and asked for again (2026-12-28). While the wheel turns it draws only 0.3 of a screen past it on its way, and nothing behind: a draw
  for a step runs in the same frame as that step, so nothing on screen is ever missing. A drag of the scroll bar tells us nothing, so as the
  wheel rests it draws the half screen on both sides again, once. What it learns waits in `learnt` until the page draws, so nothing goes by new heights and the old
  layout at once, and a part is never in both, or its field has the keyboard twice. On each draw, work out nothing from the whole
  doc: keep what comes from it until it changes, like `tops` in tc-docs. A scroll area only scrolls to
  its own children, so a page scrolls to an unseen first child, whose number never changes.
- **What can wait does, while you scroll** (`scrolling()` in `shared/quiet.js`, for all panels). Before-and-after pictures are views of their own, and
  drawing one again after a step has Herdr lay the page out twice, so they rest (`rests` in `RowViews.part`), as do clearing memory and lists that
  take turns. On a full PC that halved how long a long doc stood still (2026-12-28).
- **Ask for a long list of files a hundred at a time**, through `shared/at-most.js`. Herdr refuses the 1025th thing all our panels wait for together, whichever asks, and a reload counts the old copy's until the new one has started. A wait that never ends counts for good, so a load that has to stop throws, and never waits on a promise nobody settles. `stress.mjs --installs` counts them, and `shared/fresh-engine.js` starts afresh with under 300 left. A timer's step is cut off at 500ms, so work it does for every doc looks things up in a map, and passes `TIMER` to `oneRead`.
- A long list whose rows light up or open cards draws each row as a view of its own, through `RowViews` (`shared/row-views.js`). A hover then draws one row, about 1ms, where the sidebar's whole list took 28ms and got cut off at Herdr's 50ms on a busy computer. In such a row, `cx.notify()` draws that row alone, so a press that changes the rest of the list runs through `onView` from the same file, which also draws what that press puts off, like a fold's end or a file it reads.

## What a drawing costs

- **What a drawing costs.** Read this before you design a change to a panel (Herdr 0.1.21, its source and private windows, 2026-12-24):
  - **A redraw runs a view's whole script, and then Herdr lays out the whole panel around it**, about 11ms for the sidebar. So what
    follows the pointer, a scroll or typing gets the smallest view that can redraw by itself (`RowViews.part` or `row`), and asks for a
    redraw only when something it shows changed. A push of the Inbox's confetti drew all of the Inbox, up to 34ms; in its own view it's 7.
  - **Take the terminals, `focused` and `setShared` from `shared/one-read.js`, never from "herdr"** (a test holds it). Herdr draws every panel that
    ever read its list of terminals each time anything in it changes, and with nine sessions one says something every second or two: 60 ms
    of drawing each time, which was most of the lag on 12/24. Now one row reads the list for all, and wakes only the views whose last draw
    used what's new (`shared/lists.js`). So read a session's facts in the draw, and only those you show: a view that reads
    `labels.ctx` is drawn at each change of it. A panel that reads them as it starts waits a moment for that row (`soon`).
    A step of a selection in a terminal has Herdr do the same for its `focused()`, 2.4 seconds of drawing in 80 steps (2026-12-31). So
    `focused` comes from `shared/one-read.js` too, and tells where you are from the spaces and the panes, which no selection changes
    (`shared/focus.js`). `NO_SELECTION` in `shared/lists.js` switches that off. If Herdr ever draws every panel for a selection again, a line
    in `~/.local/state/herdr-errors.jsonl` says so (`shared/selecting.js`).
    `node herdr-app/stress.mjs --talk` (a minute) fails when one such change costs over 25 ms, a note no panel shows over 45, a line in the activity log over 100, or a second with nothing new over 60.
  - **News has panels draw one after another, never in one frame** (`pass` in `shared/lists.js`). One panel takes about 45 ms with what Herdr
    does for it, two in one frame 63 and six 70, and a press in that time waits for all of it. So a panel woken by a session or a note waits
    until about 60 ms after the last one drew, small ones share a frame, and past 400 ms it goes even beside one that draws at every frame.
    While a page slides in (`hush`), they all wait. A press never waits: ask for that draw with `cx.notify()`. What a woken view runs is in
    the turn of the panel that woke it, so a `cx.sleep` there ends with that panel and never comes back: the row that's always there has the
    timer for all of them.
  - **Never write a note in a draw that reads it, unless its value changed.** Each write wakes whoever read it, so it would draw for ever.
  - **Take `shared` from `shared/one-read.js` too in what a view inside another draws**, like the Inbox. Herdr draws only a panel's outer view
    at a write, so we wake each view that read the note, and one read straight from "herdr" goes stale there (a test holds it).
  - **What `read` in `shared/one-read.js` gives is everyone's, so never change it.** One copy of each shared value serves every panel until one
    of them writes that value, or for half a minute, since a copy of all your answers takes 3 ms and going through a new one 5 more. Make a
    new object and `write` that. To check a change to who reads what, run the tests once with the value frozen in `copyOf`.
  - **In a list of rows in views of their own, give each a `look`** (`shared/row-views.js`): one string of everything the row is drawn from.
    While it stays the same the row isn't drawn again with the list. What's missing from it goes stale without an error, so the list
    gets a test with `keepRows` (`test/kept-rows.mjs`), which compares every kept row with a fresh one after each change you list.
    The Inbox, the agents, the rows under them and the list of docs all have one.
  - **A panel load, a press, a file being read or a timer has about 500ms too, and the draw's 50ms starts over each time it's cut.**
    Reading files between pieces of a panel counts against its load time, so `pieces.mjs` starts the reads together. What goes through
    every line of a long diff or every doc runs before the draw, a few milliseconds at a time (`measured` in tc-changes), and is kept.
    Work that only the draw does, and that takes longer, never finishes: a diff of 19,900 lines stayed blank until 12/24.
  - **What was asked for while a page loads is done before its first draw**, as `listIn` in tc-docs does. Drawn first, the list of docs was
    up for one frame under the doc that took its place, and that frame was the page's slowest draw. A list's first draw also stops at a
    few milliseconds (`full` in `shared/row-views.js`), and the rows it leaves out come right after, each in a draw of its own.
  - **Herdr's own motion doesn't run the script, and still isn't free.** Until a `transition` or a `spring` is still, Herdr lays out the
    whole panel on every frame, the views in it too; at rest it costs nothing, and other panels are left alone.
  - **Don't draw what's closed.** `HoverCards` adds its card only while it's open. One closed `Popup` for each row took more
    than half the time of a hover in the sidebar.
  - **`setShared` draws every mod in the window**, so tell the others once something settles, never at each step of it, and only when
    it changed. `cx.notify()` draws one view.
    A fact only one or two panels draw, and that changes while you read or scroll, goes through `tellKept` in `shared/tell.js`: it wakes the
    panels that `hear` it at once and is in shared state within a minute.
    A note that many panels read, like each agent's mark, goes through `tellReaders` there and is read with `toldKept`: each draw notes what it
    read, and only the views whose last draw read that note are drawn. It's for what each start works out again, so shared
    state gets it only with something else's save: read with Herdr's own `shared` it can be old.
    A list that mostly changes in what no panel shows, like when each doc was saved, goes through `tellOrWrite` there, which writes only
    when what's shown changed. Read either with `toldKept`. What Tommy typed never waits for that minute, and neither does a record
    that says where it is: Herdr can be stopped in between, and an old one would carry old answers over newer ones.
    Where the write has to be shared, `run` a command of the panel's own too, and it does it before the draw the write brings, and not
    after it. The Inbox's doc button drew the doc you were leaving once more first, 196ms where it's about 100 now (`ask` in
    `shared/open-page.js`). What `hear` runs only asks for a draw: it's still in the turn of the panel that told, with that one's
    `localStorage` and `props()`, and so are a sleep and a timer it starts. Docs did a press in the row over it that way for two hours,
    and a middle click on one tab closed all but the open one (2026-12-24).
  - **Herdr draws no mod while an edge is dragged**, only all of them once it's let go. A mod that's drawn at each step asked for it
    in its own `on_size_change`: ask only when the side that matters changed, since Herdr fits what's drawn to a new width by itself.
    A page whose draw needs the width takes it through `Widths` (`shared/widths.js`), once the edge holds still.
  - **A draw that takes over about 50ms is dropped without a word**, and the old picture stays, so a panel can look stuck while nothing
    fails. A virtual list runs its rows again on each frame of any scroll in its view, a list beside it included. Work that grows with
    the repo or the file goes in the load or the press, never in a draw.
  - **Dragging the window draws every panel at each step**, which is Herdr's own doing (`Window::bounds_changed` in its gpui, 0.1.21): 44 to
    47 ms a step with Home open, and 2 to 3 with a terminal alone. No script of ours runs meanwhile, so only fewer boxes on screen help.

## Work outside a draw

  - **Starting a program is the slow part of a refresh**: about 1s for PowerShell or Node on a busy PC and 0.2s for git. Ask git one
    question that answers two, start what doesn't depend on the rest at the same time, and read a folder with `readdir` from
    `fs/promises`, which starts none. It reads only inside the home folder and calls a link to a folder a file.
    To have times too, `robocopy /L` lists a folder in a quarter of PowerShell's time (`tc-docs/listing.js`).
  - **What's slow to work out from a file is saved between starts** with the text it came from, and counts only while the file and the
    code that reads it are the same to the letter (`tc-docs/saved-docs.js`). So nothing old is ever shown, and nothing has to be corrected.
  - **The engine cuts a text without copying it**, so a short piece that's kept keeps all of the text it came from. Keep a hash or a copy
    instead (`copied` in `tc-docs/saved-docs.js`): that was 8 MB.
  - **Splitting a long text by a pattern takes about seven times as long** as one `replace` pass and then a split by a plain string.

## Timing it

  - **For a timing experiment, use `measure` from `herdr-app/stress.mjs`.** Put the numbers and selected pictures outside
    `work`. Use the same temporary folder for each run so the next one can find a stopped run. Leave cleanup in place:
    the window needs its home until it closes. Use `--keep` to inspect a window after a run.
    Reserve `herdr-stress-p<process-id>-…` for timing runs only. Once that process is gone, a later run can remove
    any folder with that prefix after a day, even without a timing mark.
  - **Run the timing beside the review and the tests**, however busy the PC is, and go on editing: it copies the code as it starts. A busy PC
    only makes a draw longer, so a run with nothing over is proof, and main needs no run of its own. What's over is timed again in turns
    with main by itself, and only what's worse than main fails. That holds the push, on a busy PC too. A
    cheaper way that needs another session's file is a message to that session, never a reason to ship the slow one.
  - **The pretend pointer costs more than a real one.** After each move `pointer.ps1` posts, Windows says the pointer has left the window,
    since the real one is somewhere else, and Herdr then lays out every panel. So how busy a private window gets while the pointer moves
    says nothing about the panel under it. Time our own draws, as `stress.mjs` does, or hop once every half second and compare two versions
    of the code in turns, with a stretch of no pointer at all that has to come out the same for both.
  - **To time a piece of code in Herdr's own engine you need no window.** A folder with a `mod.json` and a `main.js` that times it at the top
    of the file and throws an `Error` with the numbers, run with `herdr-app check <folder>`. Node is far faster, so its numbers
    say little. Shared state is empty there and never saved, and what runs over 50 ms in one go is cut off, so put an `await null` between.
