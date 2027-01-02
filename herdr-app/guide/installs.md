# Memory, and what an install does

The script engine all panels share, and how a panel's next copy takes over from the last. A page of [Herdr's guide](../../docs/herdr-ui.md).

## Every load of a panel's code stays in memory

  - **Every load of a panel's code stays in memory, and all it keeps at the top of a file.** All panels share one script engine of 256 MB.
    Past about 171 in use it stops clearing rubbish, and then every panel fails at once ("could not be re-rendered", as on 12/24). An
    install of a shared file loads every panel again and leaves about 15 MB, nearly all of it code. So a global list holds a panel only
    through a `WeakRef`, as `hear` in `shared/tell.js` does, and what a file reads lives in the panel, not at the top of the file, as the
    log does in `shared/activity-view.js`: each kept a whole old Docs page or log, and an install left 45 MB with the real docs in it.
    `node herdr-app/stress.mjs --installs` fails when an install leaves over 18. Herdr
    starts a new engine once a panel on screen has a changed file, its time alone too, while over 75% is in use or a load runs out.
    Before reading new pieces, the installer estimates the peak for loaded panels. At 150 MB or more it asks for a guarded restart
    first. Only a confirmed replacement projecting under 150 MB, or keeping at most 125 MB and projecting under 171 MB, can proceed.
    If a panel fails to return, the install fails and names it. If the replacement still has too little room, another try leaves
    that engine alone until an install adds code. Close the window and install before reopening. On macOS, quit Herdr completely
    for a large update because the installer cannot request a restart there.
    A reading over four minutes old also waits. A sidebar from before memory reports
    can still upgrade under the old checks. The usual check after about five installs stays, except after a deferral.
    Nobody asks in the first minute. After that the sidebar asks at 150 MB kept after a clearing or under 40 MB free.
    Only a failed clearing or an installer request can skip the ten-minute wait. Even then, at most two starts in ten minutes across engines.
    Under 16 MB free or after a draw runs out of memory, the engine stays put. The sidebar asks every box to save and tells HQ and the
    person at the window whether it could confirm the saves. Only the button on the notice can restart the window. Terminals keep running.
    In the active Windows window the sidebar waits a minute without input and checks for held mouse buttons. Only near the memory or task
    limit does it take a three-second pause. Ordinary pressure restarts are limited to one an hour across engines. If a replacement
    starts over the line, the sidebar tells HQ once and waits for memory to recover before another ordinary restart.
    An urgent restart or installer request still goes through the usual safety checks. On a Mac it waits for another window
    to be active. Before replacing the engine it asks every box to save and checks that a later write reached the shared file on disk.
    It waits for a full second without changes so a panel can remove a sent or canceled draft. If the only copy is in
    a panel's local storage, that panel has to confirm the write or put the words back in the draft.
    It waits for its own local storage to finish writing, then asks the boxes again without giving up its turn before the restart.
    Only an explicit yes with no change to shared state or held drafts lets it restart. A pending Files edit or an
    emptied comment whose save failed waits for the next check. A box with the keyboard, even a temporary one during a reload,
    a send, a drag or an overlay other than a notice blocks both a swap and the restart button.
    Removing a comment in Docs or Changes, or setting aside a Files edit, protects Undo for one minute. A restart after that can end Undo.
    A stalled save retries silently. Only near exhaustion, after 30 seconds, does a notice name the panel to open or warn about unsaved drafts.
    Moving the pointer or typing doesn't hide a pending save. The line naming the panel stays until you close it or the save catches up.
    The sidebar records the last 90 seconds of reasons in `~/.config/herdr-app/panel-engine.json`
    and copies them to `~/.config/herdr-app/mods/tc-side/engine.json` at the swap. Neither log needs the words or pointer locations.
    Herdr can report no errors even after every panel has failed. The installer looks for a recent answer from the sidebar too.
    A blocked emergency wakes HQ through one entry in the panel error log shared by all engines. Hold updates, keep the window open
    and save or copy drafts. If the panels stay gray, HQ arranges a normal window close.
    Wait for the window to exit, reopen Herdr on the same home and running core, then check the draft and terminal before updating.
    Forcing a reload by touching a panel file can lose the last words. Never kill the process or stop the core to recover the panels.
    `shared/fresh-engine.js` says how to take it out
    when Herdr fixes #1681, #1578 and #1643. Swapping the engine ended the whole window on 2026-12-26, for what the engine had lost count of
    (`herdr-app/guide/code.md`, "What ends the whole window"). So a window whose engine is from before that fix is never swapped on purpose and gets no new
    code from 11 loads on, and `./install.sh` says loudly when the window that was open before it isn't after.
  - **The engine clears its memory in the middle of whatever runs**, once it holds half as much again as was left the last time, and that
    stops everything: 25 ms at rest and 80 to 130 on a busy PC with my real docs in it. In a draw it gets that draw cut off however short
    it is, so `tc-side/clearing.js` has it clear from a timer, between draws, once 8 MB of rubbish are there, or 24 while you type or point, and an install makes it start over
    with that. In a test freeing the rubbish took the time, about 45 ms for 6 MB of it and 130 for 38, but in the real window clearing at 12 MB instead of 24 took no less, 118 ms against 88, twice as often (12/26). So judge a change here by the draw log, never by a test alone. `stress.mjs` says how many came in the middle of one. Less
    made in each draw and each quick timer still means fewer of them: what comes from the whole log is kept until the log changes, as
    `ofToday` in `tc-side/work.js` does.
  - **Only things that hold each other wait for that clearing; the rest is freed at once.** Most come from a function made in a draw, a timer
    or a press that calls itself, or two that name each other: it stays in memory with all it can reach. So put one that calls itself at the
    top of its file and hand it what it needs, or write a loop, as `treeUnder` in `tc-side/agents.js` does. A getter or a handler put on an
    object must not hold that object either: one in `shared/lists.js` kept every session at each draw, 14 MB a minute in all, and now it's
    1.3 (12/25). `node herdr-app/stress.mjs --talk` fails when one change of a session leaves over 40 KB.

## An install

  - **When a closed install is approved**, first check the drafts as above. In the permanent checkout start
    `./install.sh --reopen <Herdr process id>` from a shell that will outlive the window. Wait for the message
    that the installer is watching before closing Herdr normally. The installer never closes it. It waits up to
    45 seconds, runs the ordinary install, then reopens even on failure unless Herdr already came back.
    On Windows a snapped window's saved size can be its old size. The installer and the restart button take the
    on-screen size and fit it to the current work area without activating the window. The button's measurement
    expires after 45 seconds and only a new process can apply it. On a Mac quit fully. `open -g` leaves placement
    to Herdr. After reopening check the position, size and maximized state as well as drafts, terminals and panels.
  - **Each place a panel has is a copy of it, which Herdr starts by itself**: the sidebar has three, and Home and the page buttons are two of Docs. It gives
    each about half a second, tries one that took longer once more, and then its place stays empty. So at a start the sidebar and Docs read most
    of their code after they've loaded (`pieces.mjs`), and a panel that was cut off all the same is loaded again by one that did start (`shared/panel-start.js`):
    four seconds after the start and up to three times. That reloads its working copies too, so it waits for a pause in your typing, room in memory
    and confirmation that drafts reached disk. `herdr-app status` has the error for as long as a place is empty.
  - **Each panel goes in as one file**, which `herdr-app/bundle-mods.mjs` makes of it at an install with the Bun that `.bun-version` pins, and
    without one it goes in as the files it is. Herdr reads, hashes and looks up a file again at every line that imports it, while the
    window waits, and a panel has 400 to 1,500 of those: the first press on Changes took 1.1 to 1.8 seconds and now takes 0.09 (12/25).
    Only a panel whose own code came out different is loaded again. That one file is then cut in pieces of about 100KB (`pieces.mjs`), in the
    `.pieces` folder beside a short `main.js` that names them. A trace names a piece and a line, and the nearest `// herdr-app/…` over that
    line is the file it's from. The installed folder has beside it only what's read by name: pictures,
    `link.js`, and the scripts Node runs with what they import. `win.mjs` and `try.sh` still put in every file, and `stress.mjs` one.
  - **A panel's next copy starts with what the last one knew** (`shared/carry-on.js`), since an update used to empty the Inbox and Home for
    about four seconds and push all under them up and back (12/25). What a view reads as it starts and shows on its first draw goes over with
    `takeOver`, as plain data. It may come from older code, so a first draw that fails on it gives it back and draws without. What's
    slow to work out goes in `together`, by the name `bundle-mods.mjs` gives the code that makes it (`SAME`): add a file there when
    it changes what comes out. Only one-file panels do this, so `win.mjs` and `try.sh` don't show it.
    So whatever a list shows that was read is handed over by the part that reads it, with which of its lines are open, and until it has read
    for itself that part doesn't go by an empty list: the picks in the Inbox were gone for as long as the log took, and a look at no answers
    forgot what each had been through (12/25). `lastKnown` has the same from disk for an engine that starts afresh. What's open on Home goes
    over with its place (`unfoldedOn`). `startedOver` in `tc-side/home.test.mjs` compares the sidebar's words before and after.
  - **A scrolled page or list starts at its top in the next copy**, since Herdr gives a new scroll there and takes a place only a frame later.
    So the copy calls `staysDown` with the old scroll as it starts, or `staysAt` with a place it noted, and its list has `down(scroll)` as
    its first children (`shared/stays-down.js`). That draws the first frame shifted, and the page says it's where it was from the start.
  - **An install stops the window for 0.12 to 0.34 seconds at most in one go, and for 0.5 to 0.7 when the engine starts afresh** (twenty
    updates in a private window, 2026-12-25). It was 0.4 to 1.7: Herdr reads all of a panel's code before a line of it runs, about 0.3 seconds
    for Docs, and shorter code reads no faster. Now the panels on screen read the new pieces ahead, 10ms at a time (`shared/read-ahead.js`), and
    then go in one after another. What the pieces make is new in each copy, so nothing a file keeps in a variable goes over. Files that
    import each other in a circle are in one piece, so keep circles small: no piece may pass 160KB (`test/cut-panels.mjs`). A long class is cut by itself. No
    file exports a `let` that changes later, or its panel goes in as one file: give out a function that says it. `pieces.mjs` names whatever
    can't be cut, and the bundler's test fails then.
    `./install.sh` puts the panels in as soon as it has them ready and nobody has pressed a key or moved the pointer for three
    seconds, 30 at most. `--now` doesn't wait for that. Never have an update wait for others to go in with: that was tried for an hour on
    2026-12-25 and Tommy turned it down.
