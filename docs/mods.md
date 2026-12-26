# Changing a Herdr mod

Verdict: nothing for you; a session reads this before it changes a mod under `herdr-app/mods`.

- **A small look change, one spot's size, spacing, color, icon or words, is looked at in my own window, live.** Run the tests and `herdr-app check`, push, install, then `herdr-app status` for errors and one `herdr-app shot <file>` of my window as it stands. Never click, type, scroll or move the focus there: a spot that isn't on screen just then goes in the close as not seen.
- **Everything else is tried in a private window first**: whatever sends, saves, deletes or takes typing, and any new page or layout. `herdr-app/win.mjs` drives it, so write no helper of your own and no sleep:
  `node herdr-app/win.mjs "do tc-docs.page=home" "shot home.png" "theme light" "shot home-light.png" close`. Each step waits until the page has drawn what it did, and the steps are listed at the top of that file: window commands, clicks, the pointer, the wheel, both themes, any size, a photo or a part of one. With `--demo` first it's on the made-up docs, repos and sessions of `photos.sh`.
  In a cloud session, `herdr-app/cloud.sh` goes before that line, and before any other here that opens a window ("In a cloud session", below).
  **The whole PC has two of these windows, lent out in turn**, and `node herdr-app/windows.mjs` says who has them. **Put `--demo` before the steps unless you need my real docs and sessions**: on a Windows PC with a Linux for windows (`herdr-app/in-linux.mjs`) that goes to one of three more there, with the same picture and mostly no line. Steps with Ctrl held, `TRY_GITHUB` and `TRY_FOLDER` stay on Windows, and `TRY_LINUX=0` keeps any call there, for what's Windows' own. Yours starts with nothing of the last session's in it and has your branch's panels, and each later call loads what you edited since. Take all your scenes in one call and end it with `close`. One left alone for two minutes goes to whoever is next, and your next call gets a new one.
- **Under it is `herdr-app/try.sh`**, for what `win.mjs` has no step for, with a folder in your scratchpad. It waits in the same line, and `TRY_WHY="<reason>"` may take a third window for a check that needs its own. `up <dir> <mod folder>` copies my Herdr home there once, puts the mod over its installed copy, and opens the window, minimized unless `TRY_SHOW=away` puts it past the edge of my screens; `TRY_SHOW=1` opens it over them, so don't. `wait <dir>` returns once it answers and fails on a mod error, `shot <dir> <file>` saves a frame once it holds still, and `down <dir>` closes it. A link pressed there is written to `<dir>/home/try-safe/opened.log` and never opens, and what a mod copies goes to `copied.txt` beside it, never to my clipboard, so a check reads those. Herdr's own Copy still reaches my clipboard: Ctrl+C on selected text in a panel, and `terminal.copy`, like Copy in a terminal's menu. A paste still reads mine, and so does a doc's "Type into <session>" button, which pastes: it would type whatever I last copied. Press none of those in a check. The window opens on one private space, in a `herdr-core` of its own, so it never shows or resizes my terminals, and `down` ends that space and everything in it. It has no GitHub sign-in, so its panels show no pull requests, reviews or CI: `TRY_GITHUB=1` on `up` gives it mine. Start its terminal in a demo folder or repo with `TRY_FOLDER=<demo folder>` on `up`, and add more terminals with the `try.sh hc <dir> run` line `up` prints: a plain `hc run` starts one in my window instead, and the test window can't show it. Only when a check needs my real spaces or agents on screen, like the sidebar's lists with real data, run `down` and then `up` with `TRY_REAL_SPACES=1`: that window resizes my terminals as it opens, so take the frame and run `down` right away.
- **For the before and after of a screen, run `herdr-app/photos.sh before <screen>` and `after <screen>`** instead of driving that window by hand. It takes the screen in my three window setups, at both sizes and in both themes, on made-up docs, sessions and changes, in about 30 seconds for one screen and 70 for all. Two sets of the same code differ only in the spinning rings. The sessions in it are the kinds a week of mine holds, from `herdr-app/stand-ins.mjs`: an HQ and its workers, a question, a small fix, one waiting on a permission, one I stopped, one at its limit, OpenCode and one just opened. A kind you meet that isn't there is a line in its `KINDS`, and every screen is seen with it from then on. A new screen is a line in its `SCENES` and a case in `arrange`.
- **For every part at once there's the Kitchen sink: run `node herdr-app/kitchen-sink.mjs`**, which draws the sections your branch's changes touch, a few seconds each. Name some to draw only those, like `kitchen-sink.mjs buttons changes-page`, or `all` for everything, which takes about two minutes. It draws every part of `shared/`, and every page of ours, in each of its states on made-up words at their worst, dark and light, on sheets small enough to see at full size, with the small things again four times as big. It prints which parts changed since the last run and what it finds by itself: words over others or cut, an icon off its line, uneven gaps, edges that nearly line up, a word alone on a line, an icon on a picture, Markdown that shows its signs, dots that aren't in a column, and one thing drawn two ways. Of a page it can be told what has to be in sight (`shows` in `pages.js`) or at its foot (`foot`). It can't see color, empty room or motion. It also times each part's draw. Look at it after each change, and add `--keep` while you're working, so its window stays for the next run. What's on it is `herdr-app/parts/tc-parts/sections.js` and, for whole pages, `pages.js` there. `parts.test.mjs` fails for a part or panel that isn't on it, and for one with a state in its code that no caption names (`states.js`), unless its `not` says why. The same thing is a doc in Herdr, `~/docs/ui-board/plan.md`, which draws itself again when it's opened after an install that changed how something looks (`kitchen-page.mjs`), so nobody keeps it up.
- **For a screen on a Mac, commit and run `herdr-app/photos.sh mac <screen>` in the background.** GitHub's Mac opens the real window with your commit's panels on the same made-up content, at a MacBook's size and sharpness, and the pictures come to `~/.local/state/herdr-photos/<checkout>/mac`: each scene dark and light, and `-screen`, which has the Mac's own window buttons and menu bar too. It takes three to five minutes once a Mac is free, and gives up after 13 with none free: say so in the close and don't wait again. Run it for a new page or layout, the sidebar's top, fonts, or anything that asks which computer it's on, not for every look change. Its time zone is UTC. It can't say how a real hand on a pointer or trackpad feels, or anything of speed, since that Mac can hold a frame back for seconds.
- **For how one thing looks on each real screen, run `herdr-app/photos.sh parts`**, about four minutes. It photographs every screen, then writes `index.html`, where an agent, a question, a heading and so on sit side by side as each screen draws them. `heavy` takes the same screens crowded, with the longest names and lists, and `few` with next to nothing: one session with no HQ, then none at all. All three use the private window only. What it looks for is in `herdr-app/parts/same.mjs`, so a new place that draws one of these things is a line there.
- **For how fast a change is, run `node herdr-app/stress.mjs` once, at the end.** It works out from your changed files which screens they draw, and times only those, in a private window on made-up docs, agents and spaces as many as mine: the pointer over them, a scroll, and typing. It says "Nothing here to time" when there's none, and only a screen that is slow is timed again beside main's. A step that gets no answer stops the run within about a minute: `STOPPED` names it, and that run is no pass. After a fix, `--only "typing in the list, tc-changes"` times just those screens and names the ones it left out. Don't run it while you're still editing, or a second time to be sure.
  Three longer runs are for a change to what they name. `--installs` is for what a panel keeps or asks for as it starts. `stress.mjs 1 5` goes through every page, Files, Changes, the search and the Inbox's questions at my size and five times that, says for each press how long until its page showed and held still and the longest the window stood, and fails for a panel that had a draw cut off, which is what "This view could not be re-rendered" is. It's for a change to how a page loads or how much it holds. `--pointer` times every screen, whatever changed. `--code <folder>` times another checkout's `herdr-app`. A test of your own calls its `measure()` with its data and steps, and a step that gets no answer throws there.
- **`node herdr-app/presses.mjs` presses, scrolls and types at random** all over a private window full of made-up sessions, with an install in the middle, and fails on any error Herdr or our panels write down. `.github/linux-tests.sh changed` runs a short one beside GitHub's tests, for a committed change to a panel only, in that Linux when there is one and else on Windows. It has 45 seconds once those tests are done, and else says `SKIPPED` and lets the push go, as with little memory free or no window. A failure prints its seed, and `--seed <n>` presses the same again. With no option it presses 600 times in about two minutes: run that after a change to many panels.
- **Never loop on your own background job's log.** Its end reaches you by itself, so start it and do the next piece of work. With nothing left to do, end the turn in one line that says what's running: you come back when it's done, and HQ doesn't take that for a stop. On 12/24 sessions sat in such loops for 14 hours, and a loop that looks for the wrong word sits there after the job is over.
- **Ask for a long list of files a hundred at a time**, through `shared/at-most.js`. Herdr refuses the 1025th thing all our panels wait for together, whichever asks, and a reload counts the old copy's until the new one has started. A wait that never ends counts for good, so a load that has to stop throws, and never waits on a promise nobody settles. `stress.mjs --installs` counts them, and `shared/fresh-engine.js` starts afresh with under 300 left. A timer's step is cut off at 500ms, so work it does for every doc looks things up in a map, and passes `TIMER` to `oneRead`.
- **A private window closes by itself after two minutes unused**, with its own core, and the next `try.sh` command for it says so. `try-safe/idle.mjs` judges, run every half minute by the `try-safe` mod inside that window, so nothing runs once it's gone. An agent at work in it, somebody who has it in front, and a command from any session that names its folder all count as use, and so does anything it can't tell. A program that opens its window more than once keeps its turn while it runs, with its process id in `TRY_HOLDER`. Whatever is at work in it, a window goes once the script that opened it was stopped, and after two hours in any case, or eight for one left open with `--keep` or opened by hand.
  Herdr records no command or shot that reaches a window, so used is a `try.sh` call, a change in the window's folder, a new turn in its core, or a `herdr-app` command in the transcript of the session that opened it. A script of your own that only calls
  `herdr-app` hides that, so have it call `try.sh` too. A core that lost its window goes the same way through `leftovers.mjs`. Still run `down` when you're done: each window holds 200 to 500 MB.
- `try.sh down` doesn't delete the scratch folder, only the private space's state and the core files, so clean that folder up yourself.
- **`tc-docs` is ours from scratch, so nothing in Herdr replaces it.** It is Home,
  Agents, Docs, Activity and Analytics, each up at most once in a tab, on any side of a session or of each other, and one alone changes in place.
  `shared/pages.js` lists the five and knows which one each pane shows, `page-buttons.js` draws the five buttons that open them (`nav-button.js` is the button, for Files and Changes too), in the sidebar's top row
  or, folded or very narrow, under it, and `docs-open.js` opens a page or a doc from
  anywhere, moves it, and closes it. The one row over a page is `shared/page-bar.js`: the page says what's in it (`bar()`),
  `tc-pane` draws it in the header Herdr puts over each pane of a split, the page itself where it's alone in its tab (`PageRow`), and its buttons send that page `tc-docs.to=<pane> press=<command>`. Home's has a search box in its middle (`finds`), a door to `tc-search` and none of its own, and in a narrow pane its icon.
  Every page on screen hears a command, so one without `to=` goes to the page that can do it, or else the one used last (`heard` in `main.js`).
  Herdr tells no page which pane it's in, so it hears it from the strip over it, which `tc-pane` draws right before it (`stripOver` in `pages.js`), and alone in the shown tab it's in that one (`aloneShown`).
  An id in its props would be simpler, and would give each page a `localStorage` of its own, with none of your open docs in it.
  What's kept about a page is kept by its pane, never by its tab.
  What's still to answer in an open doc is a list under its tab, `shared/tab-asks.js`.
  Which doc the Docs tab is named after, whether it needs you, and which one it opens on are one rule, `shared/doc-tab.js`.
  Herdr's own name for that tab stays "Docs", so read `tabFace` for what the row shows.
  `no-handle.mjs` takes Herdr's drag handle off a page beside another pane, by writing to the document where Herdr keeps its tabs.
- **Its Docs part**: `docs.js` reads a doc, and `store.js` finds the files and remembers
  what was read. What other mods use too is in `shared`: `markdown.js` splits a Markdown file
  into pieces, `page.js` draws them, and `docs-page.js` has the folders it lists, each read one folder deep, since a
  folder in `~/docs` is one task. `comments.js` draws the comments on a doc's parts, and on all of it at its end, where each is written in place but that last kind, which is written in the floating bar, and `comment-store.js` keeps them
  and finds each one's part again once the doc is saved. The strip one sits in, the box it's written in and how it reads in a
  message are in `shared/comments.js`, since Changes draws its comments the same way. Each comment is the start of a
  thread, and `shared/doc-threads.js` keeps what a session answered on it, under the comment's id. The message a comment goes in ends with the one
  command that puts an answer there (`howToReply` in `shared/doc-comments.js`), so no rule or hook tells a session to, and `addReply` is the one door
  for every kind of answer. What you write on a thread is a comment like any other, with the first one's id as `on.re`, so it waits, goes and is kept
  as they all do. `replies.js` draws an answer.
  `in-order.js` has the order the two arrows beside a doc's bar go through, which is the drawn list's as you opened a doc from it. A new part of the
  list goes in there too, and its test compares the two.
  A picture that `picture.mjs` drew has a light copy beside it, `<name>-light.png`. `shared/doc-images.js` finds it by the note in the file, so a photo
  a session saved under such a name is never taken for one, and `forTheme` picks between the two at each draw. A new place that draws a doc's picture goes through it.
  A comment on one spot of a picture is a pin, and one on a part of it an area, a box or red ink. The picture's bar has a button for each way of saying something, Comment and Draw, one press each and never a second row:
  `pins.js` has how they look, where their box goes and what's asked of `close-up.mjs`,
  which cuts the close-up in headless Chrome as it's sent and reads the panels and marks `picture.mjs` notes in a picture it draws.
  `ink.js` turns a hand's moves into a line, for the page and for the close-up alike, and `pen.js` draws it. While the button is down only `Pen`
  is drawn again, a small view that holds just the ink, so keep anything that follows the pen in there and out of the page's own draw.
- **A program or a file goes through `shared/where.js`, never through `exec("node", …)` or the `process` module.** "This computer" can be
  a Linux inside Windows (`wsl` in Herdr's settings), which can't start a script by its path in Windows. `helper` runs one of our scripts
  where the sessions are, or on another machine with `on`, and `onPc` runs what's about the screen, the clipboard or the whole PC in Windows.
  Herdr's `process.run` shows a console window for a moment, so `onPc` starts everything through `tc-side/on-pc.jscript`, which has none.
  `test/new-windows.ps1` counts the windows a start shows.
  `watchFolder` is there too, since Windows is told nothing of a change in a Linux and Herdr's own then waits forever. Give each loop
  an object of its own as `mine`, which remembers when it last looked.
- **Which questions need me is `answers().waiting` in `tc-side/inbox.js`**, and every count, notice and dot follows it. It leaves out what's live
  already and what's set aside (`shared/at-rest.js`). The walk through the rest is plain data in `shared/tour.js`: the Docs page keeps where
  it is, and the sidebar still keeps and sends every answer. `herdr-app do tc-docs.tour` starts it.
- **A question's picture in the Inbox is the one right above its choices in its doc**, or the first among them. `pictureOf` in `tc-docs/questions.js`
  finds it and `tc-side/ask-picture.js` draws the small one. The big one is `tc-docs` itself with `part: "picture"`, in a window that
  `shared/ask-picture.js` opens over the page only, so the question's choices stay in reach beside it.
  Home shows the same one over the choices (`tc-docs/question-pictures.js`), or each choice's own under it. What both share, the copies and
  when to read again, is `shared/ask-copies.js`. Each has a folder of its own in Herdr's, since a copier starts by emptying its folder.
- **The doc called Today pins itself once** (12/25): `~/docs/today/plan.md` is the first tab and the first row of the Docs page until it's unpinned, which sticks, and Home's headline has its word while it's pinned. `bin/today.mjs` has what it holds and `tc-docs/today-page.js` has it written again and lists the earlier days. `isToday` in `shared/docs-page.js` is how any page knows it, and it's never unread, since it's written all day.
- **Today is drawn as a front page** (12/26, "today is just a boring doc like that"): one story large with its picture, three small, one thing to try with a button, what's on its way and the day by the hour, since how large a thing is says how much it matters. It's still the same doc: `bin/today-front.mjs` keeps the facts in a hidden comment at the end of the file, `shared/today-front.js` reads them and has which part comes first in the morning, in the day and at night (`ORDER`), and `tc-docs/today-front.js` draws them.
  - A story's picture is one its entry links, then the one its agent saved for its card, then the first in a doc it links (`pictureOf`). With none its title stands on a quiet ground of the same size. It's read once it's near the view, and a small one is drawn from a copy near its size.
  - The headline is HQ's first line, and else the first story's title. In the morning that's what the night brought, so the headline and the picture under it are of one thing (`headOf`). In a window too short for the whole picture, its words stand beside it.
  - While I read, it stays as it is. News and another part of the day wait until the page is out of sight or nobody pressed or scrolled for three minutes, and only another day's page comes at once (`keepFront` in `tc-docs/main.js`). `do tc-docs.today=morning`, `day` or `night` shows one for a photo.
  - Finding in it, a comment on a part that hasn't gone yet, and "Read as plain text" at its end bring the doc's own parts (`frontOn` in `tc-docs/main.js`), and a day with nothing kept, from before this, is a plain doc.
- **The row of open docs looks after itself** (12/24): it holds the doc you're reading, the one before it, and any that still needs you, has something you haven't sent, or that you've pinned. `tc-docs/tidy-tabs.js` has the rule and why, and `tidy` in `tc-docs/main.js` runs it only as a doc with no tab opens, never on a timer or between tabs. No press closes a pinned doc until it's unpinned (`closeByHand`), and one on its tab nudges the pin instead. What closed is in the menu of pages on Docs and over a doc (`closed` in what `shared/page-bar.js` is told). To take the rule out, have `spentTabs` return none.
- **"Reads"**, the Inbox's last row, is one rule, `tc-docs/reads.js`, which picks from what each doc already has.
  `tc-side/reads-row.js` draws the row. It never counts as something that needs you, so keep it out of `answers()` and the folded sidebar's strip. It's in the card its Inbox opens.
- **What needs you, when a session has stopped**: a session of yours whose last words are a question (`lastAsk` in `shared/last-words.js`), but never HQ or
  what it started, since HQ reads those, and never one whose question is in a doc or on HQ's board already. One at its usage limit waits instead
  (`isLimited` in `shared/waiting.js`), and any other error needs you.
- **"You can go"** on Home and in HQ's row is one rule, `shared/leave.js`. HQ's `hq-wait.sh` writes which sessions it listens
  for to `~/.local/state/hq/can-go.json`, and each draw holds that against the live ones, so whatever the file didn't expect takes the
  words away. With no HQ nothing is said. To see it in a private window, write that file there with the sessions' addresses.
- **What shipped** is one list, `shared/shipped.js`, for the count in HQ's row and its card (`tc-side/shipped-card.js`)
  and the parade, so no two can disagree. It counts a change once however many sessions closed on it, and Activity's filter for what shipped lists the same.
- **The card behind "N shipped today"** in HQ's row says what's new for you: how many of the things you asked for went live, up to four of them, the
  newest that has a picture first with it, a line to Home for any more of yours, and one to Activity for the rest of the day's changes. With no HQ there's no such card. Which change came of
  which request is `shared/landed.js`, for Home's cards too, and where a change was is the place Activity has for it. A line has the dot of what's new
  when it went live since the card was last open.
- **The Bay's hills** are at the sidebar's bottom (`tc-side/town-strip.js`).
  `town-scene.js` paints them, as shapes: no picture and no other program. What makes it the Bay is all in `town-bay.js`: `HOURS` and
  `SEASONS` are its colors, `LAND` how the hills lie, `ROAD` the highway, `CITY` the skyline beyond the water, and the fog and the first oaks. Another
  place would be a file like that one. `oaksFor` adds an oak for each thing that shipped, 60 at most. From the first of December to the sixth of
  January one fir is lit. To take the city out, empty its three lists.
- **It's made ahead**, in slices of about 5 ms, since Herdr stops a panel's draw after 50 ms and all of it takes longer (`scene`). The last eight are kept.
  A change to what it goes by belongs in that function's key.
- **Each hour has a light of its own**, all of it in `HOURS` in `town-bay.js`: what the sun or the moon lights and what's in the shade, which side that's on, how
  long shadows are, the thin edge along a hilltop and how much the lamps show. Morning light comes from the left, the evening's and the moon's from the
  right. At night the land has little color of its own and what's lit has it: headlights on the road, the house's window, the fir and the far city. One
  hour goes over into the next in 32 steps over 40 minutes (`lightAt` in `town.js`). At rest nothing draws the sidebar, so `lights` in `town-strip.js` has each
  step made and then drawn once, with no fade, and not while you type or scroll. For a darker or a brighter night change `sun`, `shade`, `haze` and `fog`
  under `night`. The sky's own colors, with where the sun glows, are in `town-sky.js`, and `node herdr-app/draw-sky.mjs` draws its pictures again. A test
  holds the night dark, and whoever stands there clear of the ground's color all day.
- **Who stands there** is HQ and every other session, each the same animal as on Home, as a miniature. `shared/figure.js` alone says who one is, what it does, the
  day's hat and when it's asleep, and both take it from there, which `figure.test.mjs` holds them to for every state and
  holiday. Nobody holds a tool: the step is in words beside each. How each stands says how it is: at work it does what only its animal does, one that waits looks round,
  one that's done lies down, one asleep has its Zs, one whose work went wrong sits, and one that needs you looks out at you under a red dot. That's `drawnAs` in `town-crew.js`.
  Resting on one opens the card of its row, and a right click that row's menu.
- **The miniatures are drawn in the land's own cells of 2px**, in `herdr-app/pets.mjs`: rows of letters, `near` for the front, 8 to 10 cells tall, and `far` for up the hills, 5 to 7,
  so they get smaller with the land and none is taller than the house. The large drawings made smaller would be a smudge. `node herdr-app/draw-sky.mjs` makes a sheet of each,
  `tc-side/town-<animal>.svg`, and `town-sizes.js` with where each drawing is on it, and a test fails while they differ from the rows. A new animal needs its rows there too, and so does the hat of a new holiday (`HATS`).
  What can be pressed is never under 24px a side (`hitOf` in `town-strip.js`), and no two of those lie over each other. To change where the smaller ones start, change `sizeAt` in `town-pets.js`.
- **They're pets in three small ways**, and none has a clock of its own while nobody is there: one you point at looks at you and one asleep opens its eyes, a rest of a little over a
  second pats it, with a small heart, and one that slept stretches as its session starts again (`ONCE` in `town-tricks.js`, with the moment of joy as one finishes). With less motion asked for they only look.
- **Now and then one says what it's doing**, in a small bubble whose point is at who says it: the line its row already has, cut to its first sentence. With none it says nothing, or only that it finished or that something went wrong. There's one
  at a time, for six seconds, four minutes apart, and sooner only as one needs you, finishes or goes wrong. None comes while the pointer moves over the sidebar or you type,
  with a full-screen program in front, or with less motion asked for. All of it is the `SAYINGS` list in `town-strip.js`, and `RESTS_MS` there is how far apart. To stop it, empty the list.
- **Who each one is** comes from `CREW` in `shared/worn.js`: an animal everyone knows, which is its picture everywhere too, whatever program or model it
  runs, so the lion in the list is the lion on the hills. The program and model are words in its card. One is
  drawn by chance from the first fifteen that are free, the best known, and one new agent in eight is a rarer guest (`COMMON` and `RARELY`), as are all once
  those are taken. So no two on screen are ever the same, and the chance comes from the session itself, so every panel gets the same answer. A session
  keeps its own for as long as it exists: the sidebar shares it (`tc.side.worn`) and puts it on the session as the label `tc.character`, which is also
  how a terminal finds it, with `hc ls --label tc.character=wolf`. To change a name, change it there. HQ is HQ and is
  the dragon of the Chinese zodiac, which nobody else is (`HQ_WEARS`), jade and gold and never red, and one that another agent started to help it isn't one. It never sleeps, and it looks toward whoever
  reported last (`reporterOf` in `figure.js`). Beside a name it's its face alone, since a long body is a line at 14.
  One of Claude's in the cloud is one of them too, by its row's id in place of an address, and no agent here is ever the same one (`elsewhere` in `agents.js`). It has no terminal for the label, so
  `cloud.js` keeps which it is (`cloud.animals`). It doesn't walk the hills, where everyone goes by what a terminal here says.
- **Resting on an agent has its animal do its move once**, on the row and on the larger one in the card that opens (`shared/plays.js`). The row's `HoverCards` starts it as the card
  comes up, and with one up already only where the pointer rests as long as for a first card. There's a timer only while it plays, one draw of that row for each drawing that
  differs. A new kind of row says which move it has with `rowIcon` and `cards.moving(id)`, and a card with `cardFigure`. One asleep only opens an eye, and with less motion asked for none moves.
- **How an animal is drawn** is in `shared/animals.js`, from its drawings in `tc-docs`: `animal-lion-14.svg` beside a name, and `stands`, `naps`,
  `peeks`, `looks`, `calls`, `ghost` and the frames of its move for Home. Each is told by its outline and one part drawn larger than life, like a mane or a horn, since that's
  all that's left of it at 14. One of the sea has its patch of water or its floe in every drawing, so it never stands on grass. `program-mark.test.mjs` holds them to whole pixels, an edge that shows on a dark and a light window, no two alike, and no color near a state's. `town.test.mjs` holds the miniatures to standing out from the grass of every hour and season, which the thin dark edge around each is for.
- **The animals live on all of the hills**, by `tc-side/town-roam.js`: each has its own place in the row at the front, and `SPOTS` is where else one can be, by the
  house, the tree and the road, up the hill or at the water. Every 75 to 105 seconds one of them walks to another spot or does its trick (`OWN` in
  `town-tricks.js`, or else its move at work). A walk is a straight line in steps of 6px, three or four a second, between two drawings, with no path to find, and nobody stops on
  somebody else. Those of the sea have spots of their own in the bay, and go under and come up there instead of walking. One that needs you hurries back to the row. HQ never goes. A step draws the view with whoever stands there and nothing else, and there's
  none in a scroll, with the processor full, while words of yours lie in a box, or out of sight. To have less of it, raise `OFTEN.walks`.
- **A session's name is in plain words wherever a person reads it**, `calm-antivirus` as "Calm antivirus", through `called` in `shared/hq.js`. The name
  itself stays in all that is sent, matched or searched, and `toldAs` is for words to an agent. `shared/who.js` puts the two names together: the task
  first with the character quiet beside it, where none of the task's words go for it. `do tc-docs.names=first` turns that round, and `names=task` puts it back.
- **It has a place of its own under the list**, always as high. `gives()` in `sections.js` gives out the room: the lists over it have fewer rows for it, and where that
  would leave one of them fewer than its few (`MOST`), only the ground is there with whoever is on it, and nothing once the agents don't fit over that. To take it out, have
  `gives()` say `form: null`.
- **Something small always goes on in them** (`town-alive.js`): stars, the far city's windows, the lights on its mast and the light on the water at night, and by
  day thin clouds, a pair of far birds, grass and leaves in the wind and light on the water. The fog has a brighter wisp in it from a sidebar of about 360px on, and some of the fir's lights
  go on and off. Each is a slot over a wheel that `spin` turns, so Herdr moves it by itself, and none of it runs a script or draws the sidebar. It goes on when the
  processor is full too. They stand in the sidebar's own view, since a turn is cheap there alone, and Herdr paints whatever turns over all else in that
  view, so `clearOf` leaves out each that a session, its words or the fold button lies over, and fades a cloud, a bird or a wisp there. `draw-sky.mjs` draws the wheels. To have fewer, lower the numbers
  in `livesIn`, and for none at all have `lives` in `town-strip.js` say `[]`.
- **The cars, the fog's edge and some of the far windows go on by a clock**, a step every two seconds, and about every ten minutes of the night a star falls. All of that
  stops above 95% of the processor and goes on under 88%. While the window is minimized or the hills are folded away nothing in them moves, and with less motion asked for they're a still picture.
- **All of it is livelier** for as long as the pointer rests on it, and for six seconds as something ships or a session finishes, every
  two minutes at most: the fog drifts, the cars drive, more stars, light and grass join in and those at work work. It starts from where it is and slows down to that again, so
  nothing ever jumps (`town-moves.js`). That needs a clock of its own, since a mark that turns follows one of Herdr's that no panel can read or hold.
  A step draws only the views that move, seven times a second. `canMove` says when it may: not with less motion asked for or behind another window, and
  none starts during a scroll or a slide. To stop it, have `canMove` say false.
- **A day with more than yesterday** has a rocket at the right of that card's first line, which goes up as the card opens, and again at a press on it.
- **The dot on a part that changed** comes from `activity ask <number> live "…" --on <part>`. `shared/changed-parts.js` lists the parts that can have
  one and picks which do, the sidebar shares them, and `shared/changed.js` draws the dot. Resting on it says what changed, and a press opens its
  picture, or else its entry in Activity, and takes the dot off. After 7 days it goes by itself. A new heading takes `changedDot` and a line in
  that list, and a test fails when a part in the list is no longer drawn.
- **Activity's week and month**: `activity-calendar.js` draws the switch and the week, and `activity-month.js` the month. What they say is worked
  out in `activity-week.js`, `month-days.js` and `shared/spans.js`, which Node tests. That happens at a press or in a timer and never in a draw,
  since a day can have sixty sessions. A day says the same in both: `digestOf` in `month-days.js` picks its biggest stories. In the week a press on a day
  goes to it, and one on its arrow or its hours unfolds its sessions. The month keeps its older days in local storage, so raise `KEPT_AS` when a day's words are picked another way. To take a view
  out, drop its line in `VIEWS`.
- **Activity's Day is one whole day**, today until I go to another: `dayAt` in `activity-page.js`, where null is today, so it's right past midnight too.
  `activity-dates.js` draws the one control for it, the week and the month, with the small month under its date. A search is the one list over several
  days. A day the log hasn't read shows the page's skeleton (`bring`), and the week before the oldest one read comes in ahead of you. A list of every
  day had yesterday at the end of today's 111 rows, and its counts were only the newest day's. What one day costs is one kind over a whole week, so
  the line at a day's end goes to the last day that has any of the kind that's picked. The number on a chip over the list is how many rows its press shows:
  All counts the day's stories, and a kind its single entries, so one session's three changes are 1 in All and 3 in Shipped.
- **Its Home and Agents parts**: `home-page.js` lists what Home shows and the three ways Agents has, cards, steps or a table (`home-table.js`),
  `home-style.js` holds the sizes that shape a section, how many rows each list has by the page's height, and the
  charts' colors, and each `home-<name>.js` draws one of them or a few that go together. The largest is `home-asked.js` (Your requests, which HQ or a session keeps with `activity ask`, in the groups of `GROUPS` in `asked-one.js`, which are the board's columns too but for "New since you looked": what's new leads Finished there; one starts open when it needs you or holds something new to you, and `ByHand` keeps what you opened or closed, where one you closed opens again only for something that wasn't in it then, `staysShut` in `shared/stays-shut.js`, as the Inbox and the groups under Agents do too; how many each shows is `ROWS.asked` in `home-style.js`), with `home-board.js` (the same requests as a board, and the switch), `asked-one.js` (one request, all it says and does, which the list and the board share), `asked-landed.js` (what went live today that nobody asked for, under Finished with your requests) and `asked-pictures.js` (the picture an open one shows). `SECTIONS` says
  where each section goes, so that's where one is moved or taken out. The narrow column's sit two abreast on a narrower page, half of them each, and with none in it the wide one has the whole page.
  `commits.mjs` reads your commits by day and repo, and `home-grid.js` turns them into the weeks of squares.
  An agent's card, on the Agents page, says
  what it's for, what it's doing, what it finished last and its step, and is as tall as that takes or as the one beside it. Its animal
  does its move twice as it comes to a step, and then holds still (`characters.js`). Home has each agent once: `home-hq.js` stands them on a small piece of the sidebar's hills, the five steps as places along it,
  with every session at the step its work is at and what it's doing under its name, HQ at the left end, what's ready but not pushed under "To ship", and those with no known steps under "Other".
  Each step has a mark of its own on the land, a plan on a board, a house's frame, a lookout, a gate, crates and a boat, so one with nobody is still a place and not an empty line. They stand the way
  that's least tall (`laidIn`): beside each other, in rows, or wrapped like words on a second piece of land. The land is pictures (`home-land.js`), drawn by `steps-land.mjs` through
  `node herdr-app/draw-sky.mjs`: always by day on a light window, and as dim as the hills on a dark one, by day and at night (`isNight` in `shared/sun.js`).
  A session in the cloud stands there too, on the step its note says, with the cloud after its name (`home-cloud.js`). One with no note is only counted beside the heading, "2 more in the cloud, no step yet",
  unless it needs you. A press opens it as its row in the sidebar does, and one that needs you stays red after. What Home knows of them is what the sidebar told it.
  One whose question is on a card at the top only says it waits. At the right end of the headline's row `home-numbers.js` has a few of today's numbers that no other part of Home says, each a word that opens its page; they go one by one before a word of the headline is cut. `home-opened.js` is the card that opens from either. The card that opens on it, and every hover card about an agent,
  holds only whole things: whole sentences of what it said last, the whole of the picture it saved, and no code. `home-looks.js` keeps the CI
  run an agent waits on for that card, and `look.mjs` asks GitHub for it only while the card is open. A press on the picture opens the one it
  was saved with, big (`opens` in `shared/saved-picture.js`).
  `home-pictures.js` finds the picture an agent saved for its card, in `card/` in a folder of its own, which `picture.mjs`
  writes from a `card` line in its list. The card at rest shows the whole of it too, smaller, and never with words over it. It's only ever the agent's own finished work (`after` and `by` in `card.json`), in one frame that's the same on every card, filled with the photo's own edge color (`framed`). They work out no agent or Inbox facts themselves: `tc-side` shares what its lists show under the two keys in
  `shared/home-data.js`, so Home and the sidebar can't disagree. Rows the open sidebar has in sight aren't said again there:
  it shares their ids as `listed`, and `sidebarOpen` in `home-page.js` looks whether it's open. The plan's use isn't on Home:
  the card over the rings at the sidebar's foot has its bars (`shared/limit-bars.js`), read from each session's `limits` label. On a plan with no such windows,
  `herdr-app do "tc-docs.budget=300 month"` sets a month's dollars, `tc-docs.budget=300 500 month` what you aim for and the
  limit past it, `tc-docs.budget=250` a week's, and `tc-docs.budget=0` clears it. The spending comes from `token-spend --json`,
  so it's this computer's Claude Code at list prices, and its pace counts Monday to Friday. `home-facts.js` still counts it while a page is on screen, for the ring.
  `shared/usage.js` works out how each bar stands and what it says.
  Your requests leaves out one a card at the top asks already: the Inbox says which those are (`carded` in `inbox.js`), so the headline's number and the list go by one answer. What's left of that number is under "Also needs you" there, and with no card at the top under "Needs you" (`needsName` in `asked-one.js`). The rest that need you are rows there too (`request-rows.js`), and what you settle in either place goes through `shared/asked-settled.js`, so both show it at once with the same Undo.
  What you picked keeps a line in the Inbox and on Home while its work runs. `shared/picked.js` says how that's known and when the line goes, `shared/pick-rows.js` draws it, and the Inbox alone works it out (`picks.js`) and tells Home. A pick or a request counts as being
  worked on only while its session is at work, here or in the cloud (`shared/at-work.js`), and stays so for three minutes after its last turn, so none hops between two lines. The others are "waiting their turn".
  "it says 8 pics being worked on, but it says only 3 are in progress" (Tommy, 12/25).
  A request that needs you is done the same way in both: `shared/request-do.js` says what its one press starts and when it says "I've done it", `shared/request-parts.js` draws the steps and the words, and `tc-side/did.js` tells whoever asked to check it, with what you typed along with the press marked as your own words.
- **A line that folds has its arrow in the left column, and how it stands at its right end**, in the Inbox, on Home and in the sidebar's groups, open and closed, so nothing but the arrow moves. It stays
  at the right only where something else you use has the left: a question's number, the circle of what you're asked to do, an agent's character, and a computer's or a menu's icon.
  A day in Activity's week has it there too, since its words share their left edge with the lines under them.
- **Analytics is five questions about the week or the month**, each with its answer in a line and its chart under it. `token-spend analytics` (`bin/analytics.mjs`) works all of it out
  in a program of its own, below normal priority, and leaves `week.json` and `month.json` in `~/.local/state/analytics`, so `analytics-page.js` only reads those two and opens at once. It runs again once a minute while the
  page is in sight. A press on a dot or on one of the slowest reads `week-things.json` or `month-things.json` beside them, with each thing's times, and draws that one from asked to live in place of the list of the slowest. Claude Code's files are read the newest first in pieces of four seconds (`bin/usage-days.mjs`), each piece kept, also behind another page while there's more to read.
  `analytics-says.js` has every word, worked out from the numbers, and `shared/charts.js` the charts. A source this computer doesn't have leaves its question out, and one with too little to go by yet says from which day it will.
  What used the most is listed by who did it (`whoIs`): all of HQ's chats are one row, and so are a worker's of one name in one project, with a card that lists them. One with no name never joins another.
  What's usual is the middle half of the up to eight weeks before, each cut off at the same time of its last day, and a month's numbers are held against it as a week on average.
  Hours from 2am to 8am aren't in the chart of when agents wait.
- **Three notes nothing else keeps are written for it** as the day goes, one file a day in `~/.local/state/analytics/<kind>/`, by programs that run anyway (`shared/add-note.js`): how full the computer was, once a minute, by `machine.mjs`,
  each change of the plan's limits by `usage-foot.js`, and how long a session stood waiting by `agents.js`. They're kept for 90 days. A new page or chart that needs a number nobody keeps adds a kind to `shared/day-notes.js`.
- **A day in Activity is its stories**, and `shared/stories.js` alone says what one is: a session's work in a day with what I asked of it and what
  I picked, titled with what came of the first thing I asked, or my own words where nothing says. The sidebar's rows are the same stories (`day-rows.js`). `PLACES` there lists the parts of the app a busy day is sorted by, by commit scope and then by word, so a
  new part gets a line there. A part opens with its biggest story, by how much I asked for in it, and only that one says more than a line. Every count
  over a day comes from `shared/today.js`, so Activity, Home, the sidebar and HQ's row can't disagree. What went wrong is the exception: Activity counts all of it, and Home what still is. It's worked out as the log is read and in slices (`storiesSoon`), since all of it at once is over Herdr's limit and the
  page would stay empty. One kind, or a search, is a plain list, with each question in it once. The retro's `day.mjs` reads the same stories.
- **The day in a few words** on top is the first line HQ wrote in Today (`activity today -`), or a line from `activity summary`, and `summariesOf` in `shared/activity.js` reads it for any page
  that says what happened while I was away. Its first sentence is the day's headline. With none written, on a day with under five stories, or once two
  big ones went live after it (`stillSays` in `shared/stories.js`), nothing stands there, and `activity ended` tells HQ. No page writes one itself.
- **A day's recap** takes their place once the retro has written it: a theme, what happened and up to five highlights, in the same `summary` lines of the log. `day-recap.js` draws
  it over the list, `digestOf` has the week and the month say it, and `bin/today.mjs` puts it in Today and its earlier days. `wordsOn` in `shared/stories.js` picks between the two for
  every page. It's of all of them, so with a lane or project picked a day has its old line. A day without one looks as it always did, with nothing in its place.
- **What shows while a page is first read is `shared/skeleton.js`**: the bars and blocks, the pulse, the fade down the rows, and `Wait`, which says when it
  comes and goes. The list of docs (`docs-skeleton.js`) and Home's parts out of the activity log (`home-skeleton.js`) use it, sized from what they showed last,
  which each keeps as sizes only, Home's for each of the last few sizes of its pane. The card at the sidebar's foot has them for each number of its own (`Wait.around`).
  A place that waits again and again, like Files' folder or the file that's open, takes `shared/waits.js`: `Waits`, looked at on each draw, and its `rowBars`, `codeBars` and
  `pageBars`. A new list, file or card that reads something starts there, never with "Loading…". Changes' list, the sidebar's Activity and the filters over Activity's
  page take the room they had last time, kept in `localStorage`, so the first draw after a start is as tall as what comes.
- **A picture in a doc has its room before it's there**: `pictureIn` in `shared/doc-images.js` says how big it is once its file is read, before its copy is made, and
  remembers that for the next time, and `pictureBlock` in `shared/page.js` draws the block. One never seen before is taken for 16 by 9.
  To see what a panel shows while it loads, `hold 3` in `win.mjs` makes every `exec`, `hc` and `readTextFile` take 3 seconds longer, right after a start too. What a mod reads
  through `fs/promises` can't be held, so read it in the code: the list of docs, the activity log, the pictures.
- **Pictures on touching lines of a doc are a group, in the room of one** (`tc-docs/groups.js`). `splitBlocks` in `shared/markdown.js` gives each its place in it as
  `nth`, and only Docs draws them so: Files and the phone PDF show one after the other. All of it is drawn where its first picture is, so what goes to a
  piece asks `seatOf` first. A question's pictures are never one.
- **A before and an after on one line of a doc lie over each other, with a line you drag** (`tc-docs/pairs.js`): `![Before: …](a.png) ![After: …](b.png)`, or any two
  names. To the page they're a group of two whose names are `sides`, so what finds, comments on or steps through a picture needs nothing new. `fitsOver` says whether they're the
  same shape, and two that aren't, or with one gone, are drawn as a plain group. It's a view of its own, so a drag draws that and not the doc:
  what a press in it changes on the page goes through `onPage`.
- **A video in a doc plays as short animated pictures, one after the other** (`tc-docs/clip.js`), since Herdr draws no video. `clip.mjs` makes them with ffmpeg, as a
  WebP for each 8 frames, and only the one that shows and the next are up. One picture with every frame in it is out: Herdr opens all of its
  frames at once, about a gigabyte for ten seconds. The player is a view of its own, or the whole page would be drawn again for each frame.
  It stops where nobody sees it: a piece that ends without its view having been drawn again holds there. On a Mac it takes `ffmpeg-full`, since
  Homebrew's plain `ffmpeg` can't make a WebP; without it a press opens the clip in the computer's own player.
- **A row in Activity has its card's headline**, out of the log alone (`atFirst` in `shared/gist.js`), so it's there at once.
  In the sidebar it's the longest short form of it that fits the row (`shared/short-title.js`): the first clause, a decision's answer before what was
  asked, or else a cut at a word with its dots. A clause goes without dots only when it just adds something, so a short title never claims more
  than the whole one. It's worked out from the entry, so nothing has to log a second title.
- **No section takes more of the sidebar than it needs**: each shows a few rows however short the window is (`MOST` in `tc-side/sections.js`, five, and seven of Activity),
  and what's left of a taller one goes a row at a time to the list that has the fewest (`tc-side/room.js`). What failed or waits for me is in
  sight whatever that says, `needsYou` there, and a list I opened with "Show 15 more" takes no room from the others. For another number, change `MOST`.
- **The mark in front of a pull request is what kind of change it is**, wherever one is listed: a star for a feature, a wrench for a fix, a flask for a
  test, a box for a build and a broom for the rest, from `CHANGES` in `shared/titles.js`, which reads it off the title's `fix(chat):`. A title with none has the
  mark of a pull request. The mark's color is still how it stands, and the words at the end are too, except on a draft, which has the part it's of there, since the heading says how many are drafts.
  Those to act on come first, then each kind with a little room before the next (`placeOf` in `tc-side/work.js`), and one that failed stays there once somebody is on it, or a press on Fix it would send its row away.
- **The PRs list covers the repos worked on in the last seven days, less the ones you hid**: a repo stays for a week after the last session here
  left it, and a cloud session on it counts too. `Pipeline` in `tc-side/pipeline.js` keeps each with its main checkout's folder and asks GitHub
  about one nobody is in every five minutes, not every one. A cloud session on a repo no session here was ever in has no folder to ask from,
  so that repo isn't listed. "Hide shop's pull requests" on a row's right click puts a repo away, and the line at the end of PRs brings it
  back. The hidden ones are a plain list of names in `~/.local/state/herdr-hidden-repos.json`, like `["billing", "me/old-shop"]`, which a session
  can write too (`shared/hidden-repos.js`). A menu's work ends as it closes, so the sidebar writes that file. A session in a hidden repo
  still shows its own pull request on its row.
- **Every row of Activity has its kind's icon**, in the sidebar too. An ordinary shipped row had a quiet dot there for an evening
  (259a), and I took it back on 12/24: it looked left out for no reason.
- **"New since 10:02am"** in Activity and the sidebar's list is one rule, `shared/new-since.js`: when I last had either in view, how long I have to be
  away for the line to come, and how long it stays once I'm back. What I decided myself is never news.
- **By priority an agent's row holds its place**, by one rule, `tc-side/calm-order.js`: those at work or waiting stand as they were started, one goes up
  the moment it needs you or went wrong, and down once it has been finished for 30 seconds. Its waits are the numbers at the top of that file, with what
  they were picked from. The keys go by the same order.
- **"Quiet 22m" on an agent at work** is `tc-side/progress.js`, first on the line under its name. Its message, step, turn and context count as progress, never its screen, and
  `QUIET_MS` says how it was picked. An agent that doesn't say how full its context is never gets it.
- **Every icon is Phosphor's, in bold, and `herdr-app/icons.mjs` is the one list of them**: our name for each beside its name there. The code
  uses only our names, so another set goes in by changing that list. For a new icon, add its line and run `node herdr-app/icons.mjs
  tc-docs/<name>.svg`, which draws it from Phosphor's own files. Never draw one of Herdr's (`mods/workspace-chrome` and the like), which are
  another set, and a test fails for it. None is filled for being where you are, since its button
  has a background for that; only a mark whose fill means something is, like a pinned pin.
- **Icons have a gutter**: a list or a card with some has them in one narrow column at the left, a heading's fold arrow too (`headArrow` in
  `tc-side/parts.js`, `COLUMN` in `shared/agent-card.js`), and all words start beside it. A row with a mark of its own there has its arrow at its end.
  A section of the sidebar has its icon there instead (`SECTION_ICONS` in `tc-side/section-icons.js`, one per meaning), and the arrow only while it's folded or the pointer or the keyboard is on the heading (`headMark`). A heading inside a section has the arrow alone.
  A drawing that isn't in the middle of its frame stands off that column's line, which `ACROSS` in `icons.mjs` puts right.
- **What an Activity entry says at a glance is picked by `shared/gist.js` and drawn by `shared/gist-view.js`**, for the sidebar's card and
  the Activity page alike: a short headline, then one sentence or up to three points.
  Under them `shared/took-view.js` draws how long it took, to scale.
  The words are out of the whole report, without how the work got there (`HOW`), what was checked (`CHECKED`) and lists meant for the next
  builder (`ASIDE`). When a card says something odd, print what it picks for every report on this machine before changing one of those
  lists, since a word that fixes one hides another.
  The card's title comes first, and the picture its agent saved for its card on the Agents page (`shared/saved-picture.js` finds it) is a thumbnail beside it, in one size
  on every card (`shared/thumbs.js`). `small-picture.mjs` cuts it once, outside a draw: the busiest part of a tall or a wide one, and a tiny one whole.
- **The three rings at the sidebar's foot are `usage-foot.js` in `tc-side`, and `machine.mjs` reads the computer for them.** `meters.js` draws one: a ring around a 12px icon,
  a pixel to a line. The first is the Claude limit nearest its end, off the sessions' labels, and with no limits the budget as Home last counted it, or not there with neither. CPU is the share of
  time the cores weren't idle, never Windows' "Processor Utility", which reads near 100% on a PC that only runs fast. Every window shares one reading in
  `~/.local/state/herdr-machine.json`, taken every 10 seconds and by none that can't be seen. `HIGH` says from where each turns amber.
  Beside each is its number, and its name too, where that fits past the computer's button (`fit`), so narrower the names go first and then the numbers. With one computer that button is only an icon,
  and the names show at the widths the sidebar is kept at. With another added it has a name and an arrow again, and then, with all three
  rings, the numbers show from 421px and the names not at all, since they would need 536 and the sidebar stops at 480. Without a Claude limit there are two rings, and the names show from 415px.
  The card has every number, and it alone has the rest: GPU, disk, network and what's at work. Those come from `vitals.mjs`, asked again about every three seconds and only while
  the card is up in a window that can be seen, and a reading that changes nothing draws nothing. As it opens, `vitals.mjs quick` asks beside the first one for what needs no
  second look: RAM, disk and GPU. The card has its full height at once, with the last numbers if they're under five minutes old, dimmed until the new ones are in, or else bars.
  **Each reading draws it once, and only digits change** (`usage-past.js`): a number that changes is up against an edge, its unit or its own word, a speed keeps its unit until it's under a tenth of it,
  and a program keeps its place until one at least twice as busy needs it. What goes up and down by the second, CPU and the network, is a graph of the last minute, and what fills up is a bar.
  The graphs are only of readings taken anyway, kept in memory: CPU's has the rings' ones from before the card opened, and the network's starts with it. Each goes up to its own most, which is said under it.
  Beside each part is which one it is, "Ryzen 7 7800X3D". `parts.mjs` finds that out once a day as the card opens, never in a reading, and one it can't find says nothing.
  Under CPU, your sessions are one line, with all that Herdr's core started, and count in no other. The rest go by a plain name: `program-names.mjs` has the list to add to, and one that
  isn't in it is called what it says it is, asked for in the reading after it first showed up. "Commands that just ended" is the CPU's time that no program still running explains, which on a PC full of tests is
  often the most of all: a burst of `git` takes it from 20% to 41%.
  "Everything else" is what's left of the number above, so the lines add up to it.
  Each part has one color in its ring, icon, bar and graph (`color` in `usage-foot.js`), mixed from the theme's terminal colors so any theme has them, and none is the amber of nearly full.
  Neither list in it grows while it's up: it has the room it opened with. What a computer can't say has no line. On a Mac the GPU's heat and watts need `macmon`
  (`brew install macmon`), and Windows gives CPU heat only through a driver, so it isn't there.
  The list of machines and Settings beside them are Herdr's, copied in `footer` (`main.js`), so take its changes there.
- **What an agent used, and when, is at the foot of its card**, `shared/spent.js`, the same on every card about one: a column for each stretch of the session's own life, from its first
  answer to its last, then from when to when and what it came to, and then its share of all this computer used today with where that ranks. Resting on a column says when it was and what was used in it, on the
  share who used the most, and on the dollars what's in them. The columns are dim so the agent's question stays the loudest thing there, and the one its tooltip is about lights up. The share is never one of the plan's limit, since claude.ai and other computers count there too.
  `tc-side/spent.js` has it counted once a minute by `token-spend live` (`bin/live-spend.mjs`), a program of its own that reads only what was added to each session file and keeps how far it got in
  `~/.local/state/live-spend.json`, so nothing is read as a card opens. It keeps what was used by ten seconds, and `chartOf` there picks how long a column is, the shortest of `STEPS` that needs no more than 48,
  so ten minutes and several days both fill the card. Deleting that file only makes the next count a full one, and so does a changed price. A model used today with no price in `bin/token-spend.mjs` takes
  all of it off every card, with the model's name in Herdr's log. The columns' own parts are drawn only with the pointer on the chart, since at rest they were most of what the card cost.
- **The sessions in that card are `heavy-sessions.js`**, read only as it opens. "Finished" there is `finish.mjs`'s word, as on "Close finished", and its short reasons are beside the long ones in
  `WHY` (`shared/session-stands.js`). Its × is the one on a tab, below. A closed one keeps its row
  while the card is up, so the next press can't hit another.
- **Leftover programs in that card are `leftover-rows.js`, and `leftovers.mjs` says which there are and ends them.** It goes by the names an agent leaves in the environment of what it starts,
  never by a program's name alone, and lists one only when its session is over, nothing alive started it, no live terminal works in its folder, and all of that holds for everything it started
  too. What it can't tell, it leaves out. Ending looks again and kills only the same number with the same start time. `leftovers.ps1` reads other programs' environments, which can hold keys,
  so it hands on only the names in `MARKS`. Of Herdr's own `hc` only a frozen `hc label` is listed, and a test window's core that lost its window, which `try.sh` notes the session of (`started-by`).
  One that has been left over for `LEFT_MS` (30 minutes) ends by itself only when it's sure to be idle: a server with an open port nobody is connected to, in a tree with no other step to come and no connection of its own, or Herdr's own command
  that's done in a moment, that did nothing at all since. Any other script can be a job that's still at work, so it says "may be working" and only its own × ends it. "End all" skips those, and what's in use. A private window is left to close itself, and a private core without one ends only once its `used` file is that old. That runs as the card opens and just after a
  session ended, on the tick the meters have, so there is no timer for it. Each is a line in `~/.local/state/herdr-leftovers.jsonl` with the session that left it, which is where to look for a wrong one.
- **"Close finished" on the sidebar's Nothing new heading is `finished.js` and `finish.mjs` in `tc-side`.** The script judges and closes, and
  the other draws. The reasons a session stays open are `WHY` in `shared/session-stands.js`, and what counts as finished is in the header of `finish.mjs`,
  which asks as `finished-workers.sh` in the `hq` skill does, so a change to one is worth making in both. Try it on sessions you start in a private window.
- **"Cloud" is the sessions that run in the cloud**, Claude's or another system's (`docs/cloud.md`), over the reviews. `bin/cloud-sessions.mjs` has where it's known from, and `cloud.js` in `tc-side` asks it
  once a minute while the window shows. No script can ask how one stands, so that is what a session here last saw with `ListAgents`, and never said as if it were now, or its own note.
  **Its note** is how one started by `start-cloud.sh` says its step and what it's doing (`cloud-sessions note`): a small file on the branch `cloud-notes` of its repo, read in the same question at GitHub as its last push. Only a repo with
  the script has that, and the newer of the look and the note counts.
  One that needs you keeps its mark, opened or not and for days, until a look, a push or its note says it goes on, or it's over.
  A row is an agent's (`AGENT_ROW` and `stepsPx` in `agents.js`), with what it says it's doing, or else its last push or what it's for, as the second line, and an agent's marks at the same places: its five steps with a note, and one mark without.
  A ring turns only while a look or a note from the last 25 minutes says it works. An idle one is dimmed, says "Idle for 12m" and stays under the rest until a session here has read its last words, since idle isn't over: it can wait for a review.
  What a row says and its card are in `shared/cloud-row.js`, which Home's steps use too.
  The heading's tooltip says when it was last checked, which is when GitHub last answered, so there is no button to ask again.
  Try it with `node herdr-app/photos-demo.mjs cloud heavy > <dir>/home/mods/tc-side/cloud.mjs`.
- **"Reviews" is the pull requests that ask for you or your team**, in the sidebar and on Home, from
  every GitHub `gh` is signed in to. `reviews.mjs` in `tc-side` asks, once every two minutes and only to read, `reviews.js`
  there keeps the answer, and `shared/review-card.js` has the row's words and the card for both places. A GitHub Enterprise
  Server can be behind github.com, so check a new field against the schema `reviews.mjs` names. To try it, put a stand-in for that
  script in the private window's copy: `node herdr-app/photos-demo.mjs reviews heavy > <dir>/home/mods/tc-side/reviews.mjs`.
- **`tc-tabs` is the row of tabs over the sheet**, our copy of Herdr's `sheet-tabs`. `shared/tab.js` says what a tab is called
  and which mark it has, there and in the search, and `hidden.js` lists them all when they
  don't fit. `shared/tab-strip.js` shares out the room and goes sideways, there and for the open docs in `tc-docs`: a tab is as wide as what it says, the widest give way first when they don't all fit, and while the pointer is on the row none changes width, but the one that comes where another closed is as wide as that one was. `shared/tab-drag.js` is the dragging of both, and says to each row where one landed; an open doc's stays with the pinned ones or with the others (`spanOf` in `shared/page-bar.js`). `shared/tab-name.js` draws the names, and one too long for its tab fades out in place of dots. The open tab stands clear of the pane with every Pane gaps, and `shared/gaps.js` says what that setting does change. An agent's name and mark come from the same shared files as its row in `tc-side`, which also shares the marks only it
  knows, like a failed CI run, under `MARKS` in `shared/work-states.js`. Resting on a tab opens the card its row has there:
  the row of tabs asks for one agent under `TAB_ASKS` in `shared/home-data.js`, and `tc-side` answers with that one only.
  It's the only row over a session alone in its tab, so where that one works and a ⋯ button are in it too (`strap`).
- **A tab dragged down onto a pane goes beside it, and `shared/beside.js` is all of that**: which side lights up, "Show beside this tab" in a tab's menu, and "Move to its own tab" in a pane's. Herdr has no command that takes a pane to another tab, so `tc-tabs/move-pane.mjs` writes its place into the layout Herdr keeps, in one write on the version it read, and the program under it never notices. It never uses `terminal.park` or `terminal.keep`: those leave a program with no tab in between, move the keyboard and split a pane you didn't pick. A tab on another computer and the open tab itself can't go, nor a page where it's up already, and a label under the pointer says why. A write there holds once it went through: Herdr's own saves carry a version too, and one that's too late gives way with "Layout changed elsewhere". A name you gave the tab comes back with its pane (`tc.beside.names`). While one is over the panes no hover card or tooltip opens (`dragsTab` in `shared/hand-over.js`). A pane can't be dragged back up, since Herdr's own grip never leaves its tab until its #2164 ships. `move-pane.mjs` goes once Herdr moves a pane to another tab itself, and its top names the pull requests. What shows meanwhile is the pane you'd get (`shared/landing.js`): it comes up from the window's side of its half, slides to another half, and the open pane is only covered, so no terminal gets a new size until you let go. After the drop a second overlay without the keyboard keeps it there until the pane's own strip is drawn (`stripUp` in `shared/edges.js`), since Herdr says a pane has moved a moment before you see it. The row of tabs does each move (`rowDoes`), since what a popup or a menu starts ends as it closes, also with `owner: null`. A drag in a row of tabs has its empty slot from there too, so a new drag that shows where something lands asks it for `landing` or `landingSlot`. `LOOK` in it is the one word to change for another of its three looks.
- **`tc-menu` is every small menu Herdr would draw itself**: a right-click on a terminal, a tab, a space or an agent, and the + beside the tabs. `items.js` lists what each one holds, copied from Herdr's `menu`, `new-menu` and `sheet-side`, so look there for new items after an update. Left out on purpose (12/23): agents other than Claude Code and OpenCode, New space and the worktree rows in the +, New tab on a tab, and sending right-clicks to a terminal unless it's on. The + also opens our pages, and Files and Changes, as tabs: `openPageTab` in `shared/docs-open.js` and `openPanelTab` in `shared/panel-tab.js` go to the tab a space already has before they make one. A menu inside one of our panels is `shared/menu.js`. One a mod opens over the window goes through `shared/open-menu.js`, which leaves room for its shadow.
- **A question in the middle of the window is `tc-ask`**, our own box, which `openDialog` in `shared/dialog.js` opens, one at a time. It says what ends and by which name, its button says what it does, and Enter presses whatever has the ring. Red (`ends` in `shared/look.js`) is only for a button that ends an agent at work or waiting on you, and the ring starts on Cancel then. Herdr's own `confirm` still opens for a command it asks about itself: `space.close`, and closing a space's last tab or pane, without `confirmed: true`.
- **Close a tab, a pane or a space through `shared/close-tab.js`**, never `run("tab.close", …)`, since Herdr ends an agent still working in it at once and for good, and asks about a space in its own box. It asks where an agent works or waits on you, and before a whole space goes, unless that holds only our pages and idle shells. `shared/idle-shells.js` says what idle is, and whatever it can't tell isn't. That look takes about a second, and `tc-tabs` does it, since a menu that closes itself stops with its work half done. Try a change to it on real shells in a private window: a job in the background, a loop at the prompt, a thread job a script started, and a hidden server whose starter has ended. The keys come through `tc-tabs` (`shared/own-keys.js`, written by `set-keys.mjs`), and the × over a terminal is `tc-pane`, our copy of Herdr's `sheet-pane`. A command from a shell or an agent never asks. A worker that opened itself beside HQ (`side.mjs` in the `hq` skill, whose panes' ids start with `side:`) goes back under HQ instead, and isn't ended.
- **A × that ends a session goes through `shared/close-twice.js`**: on a tab, over a pane, and in the usage card. After one press it says what closing would lose, by `shared/session-stands.js`, and the second closes. Where `close-tab.js` asks, it asks on the first. A tab or a pane of pages closes at once. The middle button, the keys and the menus still close in one go, and ask in the box where the × would say "Needs you".
- **Rename one through `shared/rename.js`**, which asks in the same box and shows the name it goes back to when left empty. `run("tab.rename", { id })` without a name opens Herdr's `prompt`.
- **`tc-notice` hands every notice on**, Herdr's and any mod's `notify()`, as the layout's `toast` says. Herdr opens each in the corner, and it closes that at once, before it's drawn. An agent's own goes nowhere in the window, since the Inbox, the sidebar and Herdr's sound have it, and
  one that needs you is a notification of the system's while another app is in front (`shared/tell-outside.js`). The rest is drawn in the row of tabs (`mods/tc-tabs/strip-notice.js`). What newly waits in the Inbox rings from `mods/tc-side/rings.js`.
  A failure stays until it's closed, slides in once and has one light in its color (`flare` in `shared/notices.js`). Once there was time to read it, it narrows to its title. Where the row has no room for its words, a card opens under them for a few seconds (`mods/tc-notice/card.js`), as an overlay that never takes the keyboard. So raise something that failed at the level `error`: a `warning` goes away by itself.
  A wait begun while one panel wakes another belongs to the first, and ends with it: `cx.sleep` there never came back once the notice had closed, so what follows a wake runs on the row's own timer.
- **A push or a pull request CI failed is said and acted on from one place**, `shared/failures.js`, and drawn by `shared/failure-view.js`: who has it, Fix it, Dismiss with its Undo, and why it failed. A new place that shows one takes those. Fix it gives it to whoever had it last, else the session that pushed it, else HQ, else a new session in the repo. What was done about one is kept by its run, so a newer run starts afresh. A failure on a branch with no folder here never shows, unless the session that pushed it is open. `photos-demo.mjs` has a made-up push and pull request that failed.
- **Anything sent to a session goes through `deliver` in `shared/deliver.js`, and looks sent from the press.** Herdr's own `hc()` stops after 30
  seconds, and herdr-core holds a message for up to a minute after the last key in that session, so a Send of its own would fail there.
  It goes by keys, so a box emptied with Esc or Ctrl+W still counts as a draft. `deliver` looks in the box first, holds what a draft is in the way of
  itself, and frees a box that's really empty. Only `isHeld` says a draft holds a send: `isLate` is time alone, and a slow computer is late too, so it says "on its way" and never asks for anything.
  What's kept says sent only once it has arrived, so a reload never takes one for gone. What's drawn asks `goingSince` in
  `shared/doc-answers.js` (Docs), `shown` in `tc-side/answering.js` (the Inbox) or `goes` on a comment (Changes) too.
  **It takes `{ address, chat }`, with `chat` from `chatAt(address)` asked in the press itself.** An address outlives its agent: another one can
  start in that terminal, and `/clear` begins another chat, while words wait for a draft, for their turn or for a reload (2026-12-25). So it looks who's there
  right before it types, and with another chat there it throws and the words stay with you. `/clear` is seen only in Claude Code on this computer;
  for any other agent or machine it's the program that counts. Keep `chat` beside any address that's sent to later.
- **A box someone types in keeps its words and the keyboard when its mod is reloaded**, through `shared/keep-typing.js`. Herdr starts a mod over whenever one of its files is saved, so without it an install takes both away mid-word. A new box calls `on` and `off` with its focus and blur, as the ones in `tc-search` do. The name in `tc-ask` doesn't: it's open for seconds, and starts with the old name again.
- **A comment in Docs is one thing wherever it's kept.** A doc that moved to another folder has its comments in both places for a while, and a page or the Inbox can still know the old one. So whether one is on its way (`isGoing`) and that it went (`commentsWent`), both in `shared/doc-comments.js`, go by its own id and never by its doc. A Send that waits behind another has an entry of its own under its own id (`next` in `shared/doc-answers.js`), which only its page keeps up. Whoever finishes it for a page that's gone takes that entry away first (`takes` in `tc-docs/answers.js`), and one whose entry is gone sends nothing, so it goes once whoever is faster. What went is its words and its drawing (`wayOf`), so either one changed since goes again.
- **What may have arrived goes again only with a press made after that was said.** `lost` in `shared/doc-answers.js` has when, for an answer and a
  comment alike, and every way of sending asks `mayHaveSince` with the time of its own press right before it goes. A Send can wait for minutes and be
  finished by another page, so what it knew at the press is never enough.
- **Every place where you answer with a button has the box for your own words under them**, a question's choices and a request's "I've done it" alike: `wordsBox` in `shared/own-words.js`, never one of its own. A request's note is in `shared/request-notes.js`, the only place that has those words: a press is one record there, written before anything else, and nothing leaves this PC until its Undo is over. Only then does `Settled` in `shared/asked-settled.js` save it, so an Undo takes away that one record and never has a save to take back. Keep it that way: saving first and undoing after let words go that were taken back. A save goes by the press's own id (`activity ask … --press`), which the log takes once, so one that was cut off is simply done again. What goes with "Not now" is told to whoever asked and is never in the log. Of a question the sidebar owns the draft, since only it can keep one with HQ's board, follow a question HQ rewords, and send, so any other page goes through `HomeWords` in `tc-docs/home-words.js`, and there's one draft everywhere.
- **Every press that starts something can be taken back where it was made**: before it's sent, with a button that says what you get, like "Keep it as it is" under an answer you're changing, and after, with an Undo that stays as long as `shared/undo-time.js` says, longer while the pointer is on it. An answer you're changing is still answered, so nothing counts it as needing you (`stands` in `answering.js`), and words you typed and then dropped are a press away the next time you change it, never back by themselves, where a Send for all would take them.
- **A box and its words are one thing, and one step takes them out**: `closeBoxes` in `shared/one-box.js`. Whatever sends or drops words calls it first, before anything waits or draws. It has each box for that question or request, in every panel, hand its words over and be gone, so a key that was still on its way to it goes nowhere. Emptying the box at the next draw, as it was until 12/25, let one more key bring dropped words back.
- **Words the sidebar can't take yet are written down first, in one place**: `shared/written-down.js`, which a restart keeps. Those are what's typed on Home or on a question's own page, since the sidebar can be starting over just then, and what's typed in the Inbox while the answer before it is on its way. The sidebar takes each as soon as it can and takes it off there only once all of it is kept. Herdr can stop that anywhere, so whoever looks next does all of it again, which has to give the same: what the words make with what's there is put in the entry first (`becomes`), and nothing remembers how far it came. What's replaced goes in the same save as what replaces it, or it would be up as unsent (`track` in `answering.js`), and `test/stopped-saves.test.mjs` stops each save, once and four times in a row, with a restart at the end. Don't go by what's only in memory for how far a save came: an entry written over says in `tried` what it had been, since that can be kept already. Whatever drops an answer drops what's written down for it too, by `offList`, which first says to Home that it's been heard. An entry is written over only by the box that wrote it, so a second window or another copy of Home adds its own beside it. Until 12/26 the first were only told to the sidebar and the second were only in their box, and closing Herdr lost both. What you've typed since you last stopped for half a second is still only in its box.
- **A Send goes with what's on screen**, never with what's kept by then: each place notes what it last drew (`onScreen` in `inbox.js`, `barSaid` in `tc-docs/answers.js`, `drew` in `tc-docs/home-words.js`), since another page or the doc can change an answer between a draw and a press. A new place with a Send does the same.
- **Words you type are tested in any order of events**, since each way they got lost was an order nobody had thought of: a key between a press and the next draw, an update partway, a save that times out. `herdr-app/test/any-order.mjs` is a window with its own clock and `Words`, which keeps the books, and `test/any-order.test.mjs` does things at random to the real sidebar and Home (`your-words.mjs`), as `comments-any-order.test.mjs` does to two pages of Docs (`your-comments.mjs`). `SEED=<n> WORD=w7` does one again and says after each step where that word is, and `RUNS=500` does more. `test/any-order-board.test.mjs` does the same with your requests as a board. `STOPS=0.05` has Herdr stop one save in twenty partway, as on a busy computer, and `WINDOWS=2` opens a second window, where about 1 round in 30 still loses words (`TWO_START_ALIKE` in `last-key.test.mjs`). `test/every-press.mjs` finds each button beside your words by itself and presses it with keys around it, so a new one that doesn't close its box fails. `test/last-key.test.mjs` does the worst moments seen so far one at a time, like Herdr closing right after a key. A new place to type words gets both.
- **A count of today comes from one place, wherever it shows**: `decidedOn` and `docsOn` in `shared/today.js`, `shippedOn` in `shared/shipped.js`. The log counts entries, and one of those can hold twenty answers or say again what another said, so a panel that counted for itself said 107 decided beside another that said 102. The log works out its `decisions` once as it is read (`activity-view.js`), since a draw has no time for it.
- **A page that takes the keyboard passes on a paste**, with `pastes(e, cx)` from `shared/paste.js` first in its `on_key_down`. Herdr pastes only into a terminal, so a dictation, which presses Ctrl+V, was lost once a page had been clicked. `tc-tabs` gives it to the chat last used in the tab, and the keyboard too. A text field takes its own before the page hears it. Never bind the key in `keys.json` outside `terminal`: that takes it from the field in `tc-search`.
- **`tc-search` is the search over the whole window**, which the search icon at the sidebar's top and `ctrl-shift-p` open: pages, agents, what you asked for, docs, spaces, tabs and commands. It's our copy of Herdr's command list, which isn't one of its mods but a file it writes again at each start, `frame/palette/main.js`. `commands.js` is the table of commands with their names, groups and icons, `places.js` lists everything else, and `find.js` ranks what you type. A command Herdr adds shows up by itself, under a plain name until it gets a line in the table. The docs in it come from `store.js` in `tc-docs`, as `DOC_LIST` in `shared/docs-page.js`. What you asked for comes from the activity log itself, all 90 days of it (`requests.js`), read for only the lines about that, and a letter goes over text made ready before you type (`among` in `find.js`): with 500 long ones that's a few milliseconds. To go back to Herdr's list, change `SEARCH` in `shared/search.js` and run the installer.
- **A session's name has its animal or its harness's icon before it.** `harnessIcon` in `shared/app-icon.js` draws it, faded once the
  session has closed. A running session's comes from Herdr, and a closed one's from the activity log, through `shared/harness.js`.
  Draw a program's icon only through `programMark` in `shared/program-mark.js`, or `appIcon` over it. Herdr's `image()` mixes the edges of a drawing toward black, a gray line around it, and `svg()` in one color doesn't.
  So Claude's and OpenCode's are our own drawings, one a size, with every edge on a whole pixel, and a new size needs a new one: `program-mark.test.mjs` checks them.
  An agent's picture beside its name is its animal instead, once its program has gone through `dressedAs` in `shared/who.js`, and HQ's is its dragon. Each is drawn anew at 14,
  since the big one made smaller is a smudge. Activity has the program's plain icon, since an animal has had many tasks by then,
  but for HQ, which is always the same one (`wornIn`).
- **What Tommy uses is counted by `shared/use-count.js`**, which `tc-tabs` loads for every panel, and `node herdr-app/used.mjs` prints the list
  (`off` and `on` switch it). It listens where Herdr's elements take `on_click`, `on_mouse_down` and `id`, on the prototype they all share, so a new button
  needs only a line in `shared/part-names.js`, and a test fails until it has one. Only names from that file are ever saved, never an id, since an id can have a path or
  a title in it. A command, like `herdr-app do`, never counts, so neither does a shortcut. A private window counts only after `tc-tabs.count=try`, into its own folder.
  A virtual list tells only itself of a press, so its handler calls `pressed` from `shared/counted.js`. Time on a page stops 3 minutes after the last press, scroll or pointer move, and what you type or scroll in a session isn't seen, so that time comes out short.
- **Which project a thing is from comes from `shared/projects.js`**, and a row says it only through `inProject`, as "in billing",
  so nothing shows while one project is on the go. A list leaves out the project most of its rows share (`usualIn`), and resting on such a row says it (`leftOut`).
  A new list goes through `here`, or the switch over the pages would miss it, and one of what needs you adds `elsewhere`, the line that counts the rest and brings it back.
  Whether one thing is in what's shown is `isHere`, which takes a lane as well as a project. What has no project says "in Everyday" (`placeOf`) where it's mixed with others. An entry of
  the log goes by `projectIn`, since only a push or a ship has its repo, and a request by `askIn`: the project it says (`activity ask --project`), else its session's, else where its links go.
- **A project is in a lane, by the lists in `shared/lanes.js`**, the one place to change them. This repo names no work project there. A computer's own list is `~/.local/state/activity/lanes.json`, which
  `activity lane <project> <lane>` writes, and it wins. What has no project is Everyday. A guess is worked out as the log is read, and only one that was put right, or that's over, is written down.
  The switch lists the lanes with something in them (`lanes`), each with its projects under it. `mods/tc-side/projects.js` works out what's on the go once and tells the rest: a session's folder, today's
  log and every open request count, so nothing that needs you is in a lane the switch leaves out.
- **A small request is one quiet line, by `shared/small.js`**, whatever its lane: an answer, or a chore that shipped and wrote nothing. Two or more on a day are one line at its end, on Home and in Activity.
  One that's news keeps its own row until it was seen, and every count still has them all.
- **A list that scrolls gets `scrollBar` from `shared/scroll-bar.js`**, after it in a `relative()` box, and never Herdr's
  `overflow_y_scrollbar()`, whose square bar can't be changed. It stands in the 8px beside the rows, so nothing that lights up reaches further: where rows end closer, move the bar with `right`, or give a menu's rows `barRoom`. A doc's outline, its "On this page" menu and Changes' list of pending
  comments have none.
- **Herdr says an element's size only when it changes**, and it remembers an element by its id through a reload, so a mod that
  just loaded hears nothing about one that's as tall as before. Ask through `sized` in `tc-side/parts.js`, which is new with each load.
- **A session with no tab opens in `openSession` of `shared/session-window.js`**, never `terminal.peek`: the same window of Herdr's, with `tc-session` as its row, a copy of `peek`. While it's open the sidebar works out that one agent's facts for it (`SESSION_FACTS`), as it does for a tab's card. A terminal's address pressed in a session still opens Herdr's own.
- **Words of ours that can wrap go through `pretty` in `shared/pretty.js`**, as text on the web takes `text-wrap: pretty`: the last word never stands alone on its line, and no line is added. Markdown goes through `heldWords` in `quotes.js`, or `neat` with its quote marks curled, and what holds words that can be selected through `copiesPlainly`. `parts.test.mjs` fails for a text that skips it. Code, a table's cells, a tooltip and what's cut with "…" stay as they are.
- **An empty list says which kind of empty it is, with one way on**: `notice(words, color, button)` in `shared/notice.js`, and `failed(what, error)` for one that couldn't load. The friendly line under an all clear comes from `shared/cheer.js`, where all of them are one list, each with the fact it needs, and `shared/day-facts.js` has the facts, out of what Home has read already. A new one comes once you've been away for an hour. It says nothing while an agent's work has gone wrong.
- **Our mods look like one set, and Docs is the look I like.** Take text sizes, rows,
  corners and icon size from `herdr-app/shared/look.js`, buttons from `buttons.js` beside it, the readable or
  full width switch from `width-switch.js`, a hover that
  carries more than a line from `hover-card.js`, a list's rows from `row.js`, a text box from `field.js` (one with rows calls `caretInSight` from `caret-in-sight.js` as it changes and gets the keyboard, or a long dictation leaves it at its top),
  anything that lights up, fades, rises or folds from `motion.js`, a bar that floats over a page from `float-bar.js` (its buttons in a `floatRow`, as far apart as from its edge, and what steps through a page in `floatSteps`; it's at the page's foot however short the page is, on Tommy's word, 12/25, and what's in it is there from the start and keeps its room, since Tommy took a button that came with the last lines for a glitch, 12/25), a choice's letter from `choice-letter.js`, or `shownLetter` in a sentence, so it's a capital on screen and still small in what's sent, any other letter or number in a box from `centered.js`, who a line talks about from `called` in `hq.js`, which puts HQ in capitals, the font of code from `code-font.js`, where `codeWords` sets a branch, a commit id, a command or the path over a file's code among other words,
  a time, a date, a duration or a count from `format.js`,
  anything else from `tc-docs`, and colors from Herdr's theme unless ours would be better, so a mod follows when Herdr's own design changes. When two mods need the
  same part, move it to `shared`. For effects and mechanics, use what Herdr and its kit give. Build ours only when it's quick and cheap or fixes something in Tommy's way, and look at Herdr's open pull requests and unreleased commits first, since it may be about to do it (12/25). Looks Tommy picked stay, and are held against Herdr's own only when it ships a redesign. Websites and apps can go custom.
- **Every color and corner of the approved look is in `herdr-app/shared/look.js`.** Every panel
  takes it: it puts it on with `const t = dress(...)` in `render`, draws
  with that `t`, and types in no fill, line or corner of its own, taking what `t.hover` and
  `t.selected` don't cover from `lookOf(t)`. The shared pieces already read it, and draw a panel
  that isn't dressed as before. Changing `LOOK` there to `original` or `today` takes every dressed panel back.
- **A thing inside a rounded box is as far from its top and bottom as from its end, and takes its corner from
  `nested(outer, gap)` in `look.js`**: the box's corner less that gap, the box's line counted. One further
  in than the box's own corner keeps its own, and a button that's in several places looks the same in all of them.
  The Kitchen sink names one that's off by over 1.5px (`herdr-app/parts/corners.mjs`), so draw a new shape there in its box, lit.
  Then look at it at real size. A bar with buttons beside words sets `WORDS_TALL` from `look.js` as its line height, or the words sit a pixel high.
- **Only the main button has depth** (`solidButton` in `buttons.js`, drawn by `metal.js`, and Send in the Inbox): a steel rim whose face goes down when it's
  pressed, with a light where the pointer is. So depth means "this is the one to press", and every other button is flat, one that's off too. One
  group has one, and where many show at once the first has it and the rest are flat, as on Home. Its width is its words', so it's drawn from pieces that stretch (`stretched` in `shapes.js`).
- **One light stands behind the whole window and says how things stand** (`shared/window-light.js`), from the top left: red while something needs you, green for seven seconds as you settle the
  last of it, then a faint warm white with no hue of its own, since a warm one is near the red and a cool one near the green. Only the Inbox knows, so only it says so (`lights` in `tc-side/inbox.js`,
  told as `LIGHT`), and the red dot and the count say the same without color. It changes at once and only as that changes, with nothing that moves: a wave looked like a radar, and a second of
  melting had three times as many long frames on a busy PC.
  Its colors, its shape and its strength are numbers in one place (`shared/light-colors.js`): change one there and run `node herdr-app/draw-light.mjs`, which makes the three pictures again. They're pictures
  since Herdr has no shaders, as large as they're shown and with fine noise in them: the light has fewer shades than pixels, and without it each shade is a stripe that an OLED shows.
  Nothing can lie behind all of Herdr's panels, so each block draws its own part of the light at its place in the window: the sidebar's and the row of tabs. It's never behind a page you read.
- **With Pane gaps on, the sidebar is one raised panel in the window's frame** (`shared/frame.js`). It's four blocks of two mods, so each wraps what it draws in `sidePanel`, which draws its slice of
  the light, the panel over it and the line around that. `insideOf` in `shared/sidebar.js` says how wide what's in it is. It starts level with the panes. Over it the page buttons and the two tools float in boxes of
  their own (`floating` in `tc-side/top.js`), in one row with the tabs', and `shared/nav-button.js` has the box, how far in from it a button lies and its corner. The panel is `t.chrome` and the frame `t.canvas`; the panel lets some of the light
  through at its top and none from 330px down. Nothing in the sidebar may paint the plain background over that, or it has a dark band (Tommy, 12/24): a list says with `lit` how far down the light
  is behind it, and its end fades only past that (`shared/scroll-bar.js`). Small gray words up there take `onLight`.
- **The light runs up to the first pane.** Herdr fills what a pane's round corner leaves with the frame's plain color, so that one corner has a piece of the light laid over it (`litCorner`), a `Popup` as a tooltip
  is. It's a view of its own (`tc-tabs/corner.js`), since a `Popup` beside the tabs' rings has each step of one lay out the whole row. It lies over a box that dims the window too, where it's a shade too bright. The gaps past the first pane are plain, so the light goes out over the panes from 480 to 900px along (`shadeOver`), and all along the row with the sidebar hidden, when the window's plain margin is beside that pane. A dark
  shade beside the pane instead was a black rim around it.
- **Everything filled along the window's top is as tall and as high**: the page you're on, the open tab, Files and Changes (`buttonTall`).
- **Herdr says how tall a block is with no gaps**, whatever Pane gaps makes of it, so where something starts in the window comes from `panesAt` and
  `listsAt` in `shared/sidebar.js`, never from a block's own `size`.
- **Nothing is drawn on an edge for the light.** A box's line is see-through and its fill ends inside it (`capsule`, and `inside` in `sidePanel`), so the line is as red as the light is right there, round the corners too, and
  goes out along with it. In light a box's line is white, since a dark one was darker than either side of it, and the panel's keeps the fill under it, since at rest a white one is lost there. A line drawn on top, worked out to stand out from what's behind it, looked fake however it was tuned (Tommy, 12/26).
- **A pane is a card with no outline**, since its shade tells it from the frame, and the ones you aren't in are a quarter fainter: `VEIL` in `make-layout.mjs`, and the same number in `shared/page-bar.js` for the row
  over a page, which Herdr doesn't fade. `pane_edge` in a theme is the page's own color, but for one so black that its frame can't be darker, where it's a hairline.
- **To have something small change brightness for as long as it likes, turn a wheel behind a slot**: an svg whose strength goes up and down around it, seen through a box a few px tall, never looks like it turns, and `spin` is the only motion
  drawn without the panel around it. That holds in a panel's own view alone, where Herdr paints it over everything else that view has, so put a slot only where nothing lies over it
  (cards and menus still cover it). With something on the wheel's rim, it drifts through a wide slot, like the hills' clouds (`tc-side/town-alive.js`). The Inbox's embers glowed that way on 12/24 (`git log -- herdr-app/mods/tc-side/embers.js`).
- **A scrolled page melts into its row** (`shared/page-edge.js`), with no line, and each page draws that edge and not itself as it leaves its top.
- **An agent that finishes has a moment, and only from the real event** (`finish.js`): in front of you, its ring turns into a bead that cools to green, once. One that ended
  while Herdr wasn't in front has only its check, since Tommy found a light that stays on too much (12/23). The check stays until you've opened it. The agent you have open has neither, since you're watching it. Herdr says "done" of one with
  no tab, like what HQ runs, for as long as it rests, so there `focused().terminal` is what says you've opened it. A private window is never in front, so there none plays.
- **A shadow says how high something floats, and there are three, `raised` in `look.js`**: `card` for one that lifts under the pointer, `tip` for a tooltip or
  what's being dragged, `menu` for a tab that's off its row, a menu, a hover card or a dialog. Put it on with `.map(raised.menu)`. What lies flat on the page has none, and a test
  fails on a shadow drawn by its size. All that floats is one material: `t.popover`, which is a clear step lighter than the page in a dark
  theme since a shadow hardly shows there, with the look's `rim` around it. A tooltip is a step lighter again (`tipFill`).
- **A round thing with a line around it in a color far from its own is `ringed` from `shared/ringed.js`**, never one element with a fill and a border, where the fill shows as a broken fringe outside the line.
- **Ask for a color by what it's for, never by its hue**: `t.needs`, `t.added` or `t.link`, not `t.ansi1` or `t.accent`. The names are
  `ROLES` in `look.js`, each with the color it takes in a theme that doesn't set it, and our theme files set them all, which
  `check-themes.mjs` checks. A test fails on a hue in a mod. A job with no name yet gets one, there and in each theme file. Only code, spaces,
  file icons and a doc's kind keep the terminal's colors, and a theme can name its own for code (`OPTIONAL` there), which Files, Changes and docs all take from `codeColors`.
- **A name is medium and what's said of it is regular, in one place**: `shared/names.js`, for a session, a task, a space, a push and a question's words. Nothing in
  the sidebar is heavier but a count or what HQ says. In the font we have, medium shows only a little beside regular at 100%, which is meant: Tommy likes the calm look and wanted
  "more variety sometimes" (12/25). A task and the character that does it are `taskWords` and `whoWords` wherever the two stand together, or they read as one sentence.
- **A name in the sidebar has one brightness, and is red only while it needs you or went wrong**, and an idle one in the cloud is quieter, since that says at a glance what isn't at work: `nameWords` in `tc-side/parts.js` draws it, in the theme's stronger red for words, for
  a session, one in the cloud and a piece of work. An agent whose question is open in the Inbox counts too, while it works on. What it says beside the name still tells the two apart.
  The one that's open, a space too, has only its fill to say so. The Inbox's own rows are never red, since each of them needs you, nor are Activity's, which are over. Working, finished
  and idle had a gray each for two hours, and Tommy read it as a mistake, since nothing there said what a gray meant (12/25).
- **The Bearded themes are made on each computer** (`herdr-app/bearded.mjs`), since their GPL-3.0 license keeps them out of this repo. `shared/bearded.js` is the
  list: swap a line there for another file of the extension, and the next install makes it and takes the old one away. A color that can't be read in our panels is moved
  lighter or darker there by its contrast, so change how they're mapped in `convert`, never a made file. Settings shows about 13 letters of a name, in the order of the
  alphabet. The one you use stays when it leaves the list, since Herdr doesn't open a layout whose theme is gone.
  In a dark one no big surface is lighter than the theme's own darkest, and what's behind words keeps only a hint of its color (`calmed` and `backdrop` there): Arc Reversed's blue made a mud of the red
  light, and Tommy picks a dark theme for its dark. What needs you is a true red in each, never the theme's orange.
- **Only our own themes are supported: Tidy and the Bearded ones**, since Herdr's name none of the colors our panels ask for. Whatever offers a theme takes `OUR_THEMES` from `shared/bearded.js`. With one of Herdr's on, `filled` in `look.js` only keeps what's written readable and what needs you red, so don't tune how one looks.
- **A step of the work has one set of names and one drawing.** The names are in `shared/steps.js`, and `shared/steps-view.js`
  draws them wherever they show: five marks on a line that fills in up to the one the work is at. A green dot is done, and the one
  it's at has its state's own mark: a ring that turns while it works, a ring of dots while something runs in the background, a red dot while it needs you, a disc with an × where it went wrong, a small faint dot is ahead, planned or not, and a hollow one was
  passed without being done, which on the large one is a gray circle with a slash. CI is no step: work has shipped once it's live, and
  the mark on Shipped is what CI came to: a disc with a check, an × or a dash cut into it, or a dashed ring while it runs. It's `ci` on
  the last step, with the words for it, and before the work is live only a failure shows there. `stepLine` is the small one for a row and for every card on Agents, `stepColumns` and `namedSteps` the large
  one with names, for the table and the card that opens. Its ring slides only when the step changed while it was on screen (`walks` in `shared/motion.js`), so anything
  else that stands on a step moves by that too. Hand them a state from `stepState`, never a color, and never draw steps by hand.
  **One agent has one ring in any one view** (Tommy, 12/25: "I'm just seeing double spinners"), so nothing beside its steps draws its
  state's mark again, and only one with no steps has that mark beside its words. A row's right end is `rowEnd`, the five steps or, with none known, that one mark at the same edge, so steps that
  turn up move no mark and the name has the rest. It has no word and no time beside it: pointing at it says both, and so does the card (`step-times.js`).
  While an agent works that ring turns and the line stands still: it says "here, now", and never how far
  along the work is. Only `working` turns: waiting, stuck, wrong, idle and shipped hold still. A step that's done has its check first, the ring moves on after it as a plain
  one, and it turns once it's there. A list draws it over the row (`rowRing`, for a row with `ring: false`).
  A step it skipped is a hollow dot in every row, a job with no plan too, so rows compare at a glance. What waits is a ring of six separate dots
  (`circle-dots`), since dashes ran together at that size and passed for the ring that turns.
- **How long an agent has been on its step is worked out in one place**, `tc-side/step-times.js`, and reaches every card as `time`.
  It keeps the last 40 lengths of a step and counts only time at work. It never says when a job will be done: past jobs were
  too uneven for that to hold.
- **How an agent stands is said one way everywhere**: its state's mark, then the step and when it began, like "Review 7:40am", or the
  state's name and since when. A step nobody saw begin has no time (`began` in `step-times.js`), since the last turn's would pass for it. The dots under it say which of the five it is. `statusWords` and `statusBlock` in `shared/steps-view.js` draw it, and the names and marks are in
  `shared/work-states.js`. A resting agent has no mark.
- **What an agent is for comes from its `tc.goal` label**, one plain line HQ sets when it starts a worker, then its plan's title, then
  its pull request's. With none of them a card leads with the session's name, and nothing is guessed.
- **A session has its program's icon right before its name, everywhere it's named**, in a button, a tooltip or a sentence too.
  `named` draws a line and `namedLines` words that wrap, both in `shared/session-line.js`, from the words and `{ name, app }` of each
  session in them. One whose program isn't known has its name alone.
- Build a mod so changing it is cheap: each panel stands alone on the shared code, and a list a person might change, like kinds, steps, sections and their order, or colors, is data in one place with its default in code, read from the machine's settings where one exists, never scattered through the drawing code. That is structure, not options: don't add a setting nobody asked for, and don't split a list into its own file until another mod needs it.
- A few words that name an icon button or give a value's full form are a tooltip: `.map(tipOn(t, id, words))` from `shared/tip.js`, where `id` is the control's own. A short phrase stays a string. Anything longer is an object with the parts `shared/tip-face.js` lists, so it reads at a glance: a strong first line that says it alone, a muted reason under it, the keys that do the same, or facts as a label and a value. Lines are broken evenly for you. Every kind is in the Kitchen sink (`kitchen-sink.mjs fields`), and a new one goes there first. An animated picture goes round for as long as it's shown, so one that moves is drawn, as `picture`, and moves once. It has to add something: never the control's own words again, or what a press plainly does, or one over a whole row or card. What only teaches, like a drawing or how to use the thing, goes in its `lesson`, which stops showing once the control has been pressed twice (`shared/lessons.js`), and comes back while the pointer rests on it about three seconds. A fact that changes what you'd do, like why it's dim, stays out of there. Words drawn in the control already get `{ cut: TEXT }`, and open only where they're cut. Two controls sharing one id both show it, and a click hides it by itself. Herdr's own `.tooltip()` can't be given our look, so it stays only on rows inside `v_virtual_list`, which take no handlers. A tooltip is about one control or value and goes with the pointer. What's about a whole row, has more than about four facts, or has something to press or select is a hover card, and what a press opens is a `Popover`. A hover card gives way by itself to the tooltip of a control in its row, so give that control one and the row's trigger none. One can't open inside another, so a control within a control with a tooltip changes the outer one's words. A bar, a panel or a dialog with buttons in it gets `.map(tipRoom(t, id, pad))` from the same file, with `pad` how far in its first and last button stand, and their tooltips keep inside it.
- **A link goes through shared parts, so a new one behaves by itself.** What leaves the app opens with `openOut` and ends in `outArrow`, both from `shared/outward.js`, and a test fails on an `open_url` anywhere else. Never put the arrow on a link inside a sentence or on what stays in Herdr. What's pressed lights up under the pointer, words in a line or a row too (`lightsWords` in `shared/motion.js`, with `inside` where the row has a press of its own), and only a link inside a sentence is underlined, which that test holds to as well. A file opens with `openFile` in `shared/open-file.js`, which picks Docs, Files, the large picture or the usual program, and only the kinds in `outward.js` ever reach the system, so a press can't run a script. A Markdown file from outside the docs folders is a visitor in Docs (`visits` on the doc): it's in no list, isn't marked read and takes no comments. What a link's tooltip says is `linkTip` in `shared/link-says.js`, at once from what the panels already know (`shared/links.js`, told by the sidebar) or the address itself. Keep it agreeing with what a press does. A title nobody has yet is asked for only once the pointer has rested on the link: `mods/tc-side/link-title.mjs` asks GitHub through the signed-in `gh`, only to read, and any other page over https, and remembers the answer on this machine. Which addresses may be asked at all is `mayAsk` in `shared/link-asks.js`: when in doubt the answer is no and the address stays. The script checks the number the connection itself uses, so a name that leads to a private one is never reached. Don't loosen either without a security review.
- **A link in a Claude Code chat reaches Herdr in two ways.** Ctrl+click is Herdr's own, and `tc-docs/link.js` answers it. A plain click goes to Claude Code, whose mod `plugins/doc-links` sends it on as `herdr-app do tc-docs.link=<address>`. Both end in `openLink` or `openOrSay`, so change what a link does there. After Herdr's window restarts it no longer knows the links on screen (herdrdev/herdr-core#288), and the mod writes them again as the terminal gets the focus. That part can go once a release has that fix.
- **A pull request pressed anywhere opens in Changes, beside what you're looking at.** `openOut` sees to it (`shared/open-pull.js`), and an address goes to the browser when its repo has no folder here. Which do is `tc.checkouts`, a map of each repo's address to its folder that the sidebar tells from every folder's Git remotes. A session opens one with `herdr-app do "tc-docs.pull=<url> from $HC_TERMINAL_ID"`, which does nothing while another tab is in front. Changes compares the pull request from `refs/herdr/pull/<repo>/<number>` and never switches a branch. A press on GitHub's own mark or title there uses `openPage`, which always means the browser.
- **Which files to read first comes from `shared/focus-files.js`**: a review's `read-first.md` in `~/docs`, then the list in the description, whose form the `pr` skill holds, then plain rules. What nobody reads, like a lockfile, is told in `shared/focus-noise.js`, and what always stays, like a sign-in, in `shared/focus-sensitive.js`. A list is someone else's words, so its paths are only compared with the changed files.
- **`shared/link-spots.js` stands in for something Herdr lacks**: its Markdown text can't say which link the pointer is on (herdrdev/herdr-app#2050). It lays a paragraph's words out again unseen (`shared/word-boxes.js`) to find each link's place, once the pointer rests on it. Delete the file once that ships. A table and a quote have no preview till then: a table's column widths are Herdr's own to share out, and copying that rule would break quietly.
- **A mark behind words is ours, with round corners** (`shared/soft-marks.js`), since `highlight_range` paints a square as tall as the line. It uses the same places as the links (`word-boxes.js`), kept by the words and how they were laid out, so a resize, a zoom or another font asks again, and Herdr's square one stands there until they're known. The text stays one `TextView`, so selecting and copying are Herdr's. A mark is `[from, to, color, look]`, with `look` from `lookOf(t).marks`, and a page draws `marksLayer(t, cx)` once for all of its marks. Only a table's cells stay square: nothing says where they are. A line of code is laid out by us, so its marks need no measuring: `codeMark` goes behind the letters inside their own element, `lineShape` rounds a run of filled lines only at its ends, and `freeCorners` does it for picked letters. A row of code in Files is as tall as Herdr was seen to draw it (`codePitch`, from the view's ruler), since it draws each on whole pixels of the screen, and the fills would slip away from the words further down.
- **What a doc said before is kept in `docs-were`** in Herdr's home, a file for each version you read, two per doc at most (`tc-docs/old-texts.js`). A file is written once and never changed, renamed or merged: a doc's record in `docs-read.json` names its two, so a doc that moves takes them along. Herdr replaces a file in one step but writes a new one in place, so a new one is made empty first, which counts as none. A page can close at any moment and strand what it asked for, so nothing waits for another page's read or write, and `saveNext` does again what wasn't done. A file goes once no record names it, or once its doc has been deleted for a minute and its folder says so. `was.js` compares them with what it says now and only compares: how long a change counts as new is `store.js`'s. `shown.js` reads what a piece says from its Markdown, so nothing is compared by its signs. `woven.js` puts the old words in the text, crossed out right before the new ones, between signs too thin to see (`EDGE` and `JOIN`), which is how a copy leaves them out again. `was-view.js` draws those and what was taken out, names it in the margin, and says what kind of change a stop is. After a change to any of them run `TIMES=5000 node --test herdr-app/mods/tc-docs/was-random.test.mjs`, which changes made-up docs at random and puts the old words back together.
- **Words copied for a chat end with where they're from**, a blank line and then `From …`, through `forChat` in `shared/for-chat.js`. A path, a branch
  or a command is copied plain.
- **Any line that says an answer waits for your draft ends with `bothButton`** from `shared/deliver.js`, which only a press sends.
- Words in a hover card are `selectable` from `shared/select.js`, and only what's worth taking whole, like the last thing an agent said, gets its `copyMark`. A tooltip is gone before you could select it, so a path or a branch in one is copied from its right-click menu, with `offersCopy` from `shared/open-menu.js`.
- **Copy only copies (12/24).** A button beside it that typed the same words to HQ, Ask HQ, was tried for an afternoon and dropped as too much, so don't add one.
- **An agent has one doc, everywhere** (12/24): `publishPlans` in `tc-docs/answers.js` picks it, the one its session named with `tc.plan` or else its newest plan, and says where the work stands there (`stands` in `about.js`: the first sentence under "Where it stands"). The card about an agent has it on top (`docPart` in `shared/agent-card.js`), a right click on an agent opens it (`agentRows` in `tc-menu`, `menuOf` in `home-opened.js`), and the Docs list has those of running agents first, under In progress (`inProgress` in `tc-docs/main.js`). A doc nobody has opened never looks read (`isUnopened`), whatever its verdict.
- **A hover card is a `top`, a `body` and a `foot`** (`CardParts` in `hover-card.js`): the name or the question stays at the top, what you press and the fact people look for, like how full an agent is, stay at the foot, and only the `body` scrolls. One that fits looks like one piece, and one with nothing to press has no foot. The space between any two parts is `STEP` on every card, so give none a `gap` of its own; rows with room around their words take it off with `ROWS_OVER` and `ROWS_UNDER`. The shared cards return it, so outside a hover card take `.whole()` of it. One that needs to know whether it scrolls, to move what you press to its foot, reads `scrolls` from what `content` is given, and it stays true until the card is opened again, or a card that then fits would go back and forth. It gets as tall as half the window up to 720px, its picture included, and never so tall that it covers its own row. Past that its scroll bar is in sight without the pointer on it. A list in a menu or a pop-up says it goes on the same way, with `fades` on its `scrollBar`.
- Anything a hover opens that the pointer can move into goes through `HoverCards`, above, below, or beside its row, and never the kit's own `HoverCard`, which closes a fixed time after the pointer leaves the row. `HoverCards` keeps the card while the pointer heads for it on a slant (`shared/aim.js`), over any row it crosses. A card you can answer in, like the one over an Inbox question, sets `cards.keeps`, which says whether something in it is unfinished, so another row takes its place only after a rest, or `"keys"` while it has the keyboard, so nothing does. `finish` closes one that's done with, even under the pointer. The numbers in `aim.js` were picked by replaying thousands of made-up hands, and `hover-card.test.mjs` checks them against the moves in `herdr-app/test/pointer-paths.json`, so run it after changing one. For a part of a row that has a card of its own, like the count in HQ's row, give the part's card `inside` with the row's id, and it takes the row's place while the pointer is on it. On something wide that a pointer often crosses, like a tab, set `still`, so a card waits until the pointer has stopped.
- **A popup draws nothing in its first frame**, since Herdr measures what it hangs on first. So one that takes another's place goes through
  `HandOver` in `shared/hand-over.js`, as `HoverCards` and `tipOn` do by themselves: the last one stays until the next is laid out, and they
  change places in one draw. In a test, `screen` from `test/fake-host.mjs` says what shows in each draw. To see it for real, record a private window: one photo never shows a blank frame.
- **A double click on any edge that drags puts it back** (`shared/edges.js`, 12/24): the sidebar to 480 or what a narrow window has room for (`sidebarStart`), the side panel to 368, the panes of that split to equal
  shares, and the line under Spaces to its rows' height. Herdr has no such thing and tells no mod of a press on its own edges, so the row of tabs hears presses and
  releases in the whole window, never moves, and each pane's strip says where it is. It takes the whole gap and 6px past it on both sides (`PAST`), which is what a terminal keeps free around its words, and the hand may move 6px between the presses and while it's down (`SHAKES`), so it counts the presses itself (`Presses`). Herdr drags only from 3px either side of its own line, which beside the sidebar is the gap's far side, so `shared/sidebar-grip.js` drags from the rest of that gap. `pane.resize` works from the panes as last
  drawn, so borders go one at a time. A press in Herdr's dialog reaches the edge behind it too, so `herdr-app status` is asked first, only once a double click is on an edge.
  Left as it is: a double click on a button of Herdr's that closes its dialog or menu at the first click resets an edge right behind it, and while the bar that sends typed words is up no edge resets.
  Five or more panes in lines that could be split two ways are left alone. To take it out, drop `edgePressed` and `edgeReleased` from `tc-tabs/main.js`.
- **Where a tooltip, a card or a menu opens is one rule, in `shared/place.js`**: the side it's meant for, or, where it doesn't fit there, the side with more room, with its slide coming out of what it belongs to. A card or a menu has its edge on the edge of that. A tooltip is centered over it and slid in only as far as the boxes around it have it (`along`), so one at a bar's end ends where the bar's buttons do. In a part too narrow for an open sidebar it's beside its button. Only what fits on neither side slides over it. `tipOn`, `HoverCards`, `Menu` and `openMenu` all go by it, so say only which side is meant, never work a place out. Herdr draws every tooltip and card over its menus, so what opens a menu from a card closes that card first (`cards.goes`). A menu under a button gives `openMenu` the button's whole box with a `gap`, not a point under it, or one that opens up covers the button. The two cards beside the folded sidebar (`besideCard`) are the exception, since they keep their top still as they grow.
- A long list whose rows light up or open cards draws each row as a view of its own, through `RowViews` (`shared/row-views.js`). A hover then draws one row, about 1ms, where the sidebar's whole list took 28ms and got cut off at Herdr's 50ms on a busy computer. In such a row, `cx.notify()` draws that row alone, so a press that changes the rest of the list runs through `onView` from the same file, which also draws what that press puts off, like a fold's end or a file it reads.
- `on_window_mouse_up` runs before the same release reaches the control under the pointer, so clear a remembered press there from a 1ms timer, or no click arrives. The Node tests can't show the order: click it in a private window.
- **The folded sidebar's sizes are in `shared/folded.js`**: one cell, one gap between groups, and the two blocks that are another height with it folded. The Inbox's cell and the agents' counts are one group, a cell apart, with the gap over it under the pages, and the cells of the sections, like Reviews and Activity, are the next. The spaces, when there are two, stand between the cell and the counts and bring the gap on both their sides, so what isn't there takes no room. They scroll when the window is short, once the cells under them stand as close as 24px, and those only stand closer still, then scroll. **What the open sidebar shows or opens has a place folded too**: pointing at a cell opens its section's own rows in a card beside the strip (`rail.js`, `sections.inCard`), and a row there opens the card it has in the open sidebar, beside that one (`standIn` in `shared/hover-card.js`). The foot has all three rings with their numbers, and in a window under 694 tall (726 on a Mac, for the button it has there) the pages' cells get closer, and under 658 (690) only the ring furthest over is there (`ringsFit`). `resizeSidebar` asks for those blocks along with the width, and `tc-side` draws its lists itself in the draw that folds, or each would be a frame behind.
- **A folded section says at its right end the one thing it would be opened for** (`foldedSays` in `shared/folded-says.js`): who needs them or what failed, else who's at work by their figures, else the newest one's name, and nothing when none of that is worth it. It never repeats the count or the name, and gives way before either is cut (`headRoom` in `tc-side/parts.js`). Each part keeps what its rows come to beside its rows, in a `worth` of its own. The rows are only read while it's folded, and it fades with the fold's own draws. Decided and the hills say nothing: an answer you gave asks for nothing, and the hills are a picture.
- Herdr can animate opacity, width, height, left and top, and a `.hover()` style never fades, and neither does `lit` or `lights` from `shared/motion.js`, which nearly every highlight is: Herdr lays out the whole panel at each step of a fade (their issue #1759), up to ten times for each row the pointer passes. Herdr lights those by itself, so what only lights up costs no draw of ours. `Motion.has(id)` in a draw has the view drawn again whenever the pointer comes to that or leaves it, so ask it only where something else changes too. A quiet link that only goes to a page, like "See all", is `shy` from there: it shows while the pointer is on its heading and keeps its room. One that does something with the row you're on, like dismissing it or pinning it, is `trade` from `shared/row-end.js`: it comes in the place of a quiet fact at the row's end, has a stop for the keyboard, and needs a row in the right-click menu too, for a touch screen. What waits on me or failed stays in sight. A row that's selected lights up with `picked(t)`, so pointed at, selected, both, and pressed are four fills. Give everything that moves its own `.id()`, since Herdr otherwise tells parts apart by place and a removed row hands its motion to the next. A row inside `v_virtual_list` takes no handlers: one makes the whole list draw blank with no error, so those rows keep `.hover()`. Keyboard picks, row selection, tab switches and diff lines stay instant. What opens in place does it through `Motion`: `fold` on the press, `folded` around its rows (`spread` in a list that scrolls to a row, since Herdr scrolls only to a list's own children), and `foldArrow` for its arrow, which is there open and closed. The room opens first and the rows fade in once all of it is there, and shutting goes the other way, so no words are ever sliced by the edge. Herdr can't turn or scale a drawing, so that arrow is a row of drawings a few degrees apart, each shown at its moment by a delay the fold's easing gives; `gapArrow` for hidden lines and `folderIcon` do the same, and `swap` fades between any other two icons. Two icons that share an outline look pale halfway through a fade, so those get drawings too. Each needs the view's `Motion` as `t.motion`, and is one drawing while it holds still. What sits under it has to be in the same view to move with it: a `layout.resize` can't move smoothly, and each one draws every panel again, so the sidebar's three lists are one block that `tc-side` divides itself.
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
  side, and measures the rest a few at a time, out of sight, while the page holds still. On each draw, work out nothing from the whole
  doc: keep what comes from it until it changes, like `tops` in tc-docs. A scroll area only scrolls to
  its own children, so a page scrolls to an unseen first child, whose number never changes.
- **The colors in a doc's code are our own drawing over Herdr's text**, since a mod can't color part of a `TextView`. `shared/code-colors.js` makes
  Herdr's letters see-through and draws colored ones in the same places, so selecting, finding and commenting still work on Herdr's. It wraps lines
  by the same rules as Herdr, and at every zoom, as Herdr's code doesn't grow with the window. After a Herdr update, compare a wrapped block with and
  without the colors: letters that moved mean its rules or spacing changed. `shared/syntax.js` finds the words, for Files and Changes too.
- **Code you read in Files is drawn by us, and Herdr's code box is there only while you type** (`mods/tc-files/code-view.js`), since that box shows
  nothing between or beside its lines and never says how far it's scrolled. Anything beside a letter goes in `piece` there, and anything under a line in
  `setUnder`. It breaks lines where the box does (`code-lines.js`), and `code-place.js` works out where the box has scrolled to from what it hears of the
  wheel, presses and the caret. After a Herdr update, scroll halfway down a wrapped file, press the pencil and Done, and compare the three photos: a row that
  moved means one of the box's rules changed. A mouse's wheel counts in lines, `delta_lines`, and the pixels beside it aren't the box's.
- **What a drawing costs.** Read this before you design a change to a panel (Herdr 0.1.21, its source and private windows, 2026-12-24):
  - **A redraw runs a view's whole script, and then Herdr lays out the whole panel around it**, about 11ms for the sidebar. So what
    follows the pointer, a scroll or typing gets the smallest view that can redraw by itself (`RowViews.part` or `row`), and asks for a
    redraw only when something it shows changed. A push of the Inbox's confetti drew all of the Inbox, up to 34ms; in its own view it's 7.
  - **Take the terminals and `setShared` from `shared/one-read.js`, never from "herdr"** (a test holds it). Herdr draws every panel that
    ever read its list of terminals each time anything in it changes, and with nine sessions one says something every second or two: 60 ms
    of drawing each time, which was most of the lag on 12/24. Now one row reads the list for all, and wakes only the views whose last draw
    used what's new (`shared/lists.js`). So read a session's facts in the draw, and only those you show: a view that reads
    `labels.ctx` is drawn at each change of it. A panel that reads them as it starts waits a moment for that row (`soon`).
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
  - **A press, a file being read or a timer has about 500ms too, and the draw's 50ms starts over each time it's cut.** So what goes through
    every line of a long diff or every doc runs before the draw, a few milliseconds at a time (`measured` in tc-changes), and is kept.
    Work that only the draw does, and that takes longer, never finishes: a diff of 19,900 lines stayed blank until 12/24.
  - **What was asked for while a page loads is done before its first draw**, as `listIn` in tc-docs does. Drawn first, the list of docs was
    up for one frame under the doc that took its place, and that frame was the page's slowest draw. A list's first draw also stops at a
    few milliseconds (`full` in `shared/row-views.js`), and the rows it leaves out come right after, each in a draw of its own.
  - **Herdr's own motion doesn't run the script, and still isn't free.** Until a `transition` or a `spring` is still, Herdr lays out the
    whole panel on every frame, the views in it too; at rest it costs nothing, and other panels are left alone.
  - **Run the timing beside the review and the tests**, however busy the PC is, and go on editing: it copies the code as it starts. A busy PC
    only makes a draw longer, so a run with nothing over is proof, and main needs no run of its own. What's over is timed again in turns
    with main by itself, and only what's worse than main fails. That holds the push, on a busy PC too. A
    cheaper way that needs another session's file is a message to that session, never a reason to ship the slow one.
  - **The pretend pointer costs more than a real one.** After each move `pointer.ps1` posts, Windows says the pointer has left the window,
    since the real one is somewhere else, and Herdr then lays out every panel. So how busy a private window gets while the pointer moves
    says nothing about the panel under it. Time our own draws, as `stress.mjs` does, or hop once every half second and compare two versions
    of the code in turns, with a stretch of no pointer at all that has to come out the same for both.
  - **Dragging the window draws every panel at each step**, which is Herdr's own doing (`Window::bounds_changed` in its gpui, 0.1.21): 44 to
    47 ms a step with Home open, and 2 to 3 with a terminal alone. No script of ours runs meanwhile, so only fewer boxes on screen help.
  - **To time a piece of code in Herdr's own engine you need no window.** A folder with a `mod.json` and a `main.js` that times it at the top
    of the file and throws an `Error` with the numbers, run with `herdr-app check <folder>`. Node is far faster, so its numbers
    say little. Shared state is empty there and never saved, and what runs over 50 ms in one go is cut off, so put an `await null` between.
  - **Every load of a panel's code stays in memory, and all it keeps at the top of a file.** All panels share one script engine of 256 MB.
    Past about 171 in use it stops clearing rubbish, and then every panel fails at once ("could not be re-rendered", as on 12/24). An
    install of a shared file loads every panel again and leaves about 15 MB, nearly all of it code. So a global list holds a panel only
    through a `WeakRef`, as `hear` in `shared/tell.js` does, and what a file reads lives in the panel, not at the top of the file, as the
    log does in `shared/activity-view.js`: each kept a whole old Docs page or log, and an install left 45 MB with the real docs in it.
    `node herdr-app/stress.mjs --installs` fails when an install leaves over 18. Herdr
    starts a new engine once a panel on screen has a changed file, its time alone too, while over 75% is in use or a load runs out.
    The installer gets there on purpose after about five of those, once you've paused for a minute: `herdr-app/fresh-engine.mjs`, whose
    `--now` does it at once. With 150 MB kept after a clearing, or under 40 MB free, the sidebar does it by itself, installer or not. That file says how to take it out
    when Herdr fixes #1681, #1578 and #1643.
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
    then go in one after another. What the pieces make is new in each copy, so nothing a file keeps in a variable goes over. Two files that
    import each other are in one piece with all that runs between them, so keep circles small, and split a file before it gets past 250KB. No
    file exports a `let` that changes later, or its panel goes in as one file: give out a function that says it. `pieces.mjs` names whatever
    can't be cut, and the bundler's test fails then.
    `./install.sh` puts the panels in as soon as it has them ready and nobody has pressed a key or moved the pointer for three
    seconds, 30 at most. `--now` doesn't wait for that. Never have an update wait for others to go in with: that was tried for an hour on
    2026-12-25 and Tommy turned it down.
  - **A mark that turns is cheap in one place only**, about 3ms a step (seven agents at work, 2026-12-22): in the mod's own view, with no `Popup` (a closed one counts),
    `Popover`, `Menu`, `scrollBar` or `.hover()` that changes opacity anywhere in that view. With one of those, or in a view inside
    another, Herdr lays out the whole mod at each step, eight times a second for as long as an agent works: 21ms for the sidebar, 27ms
    for Files. So put the other thing in a view of its own with `RowViews.part`, and draw a row's mark over it from the list, with
    `row`'s `over`, as the sidebar does with the ring of a session at work and the one of its step. Home's sections leave the place of theirs empty and the page
    draws them over (`tc-docs/home-rings.js`): seven there cost no more than none (12/25), and a card or tooltip still covers them. Where neither fits,
    the mark is a circle half full, since a ring that stands still looks stuck, and one in a view within another is that by itself (`canTurn` in shared/work-states.js). A card
    that opened on a row is the exception (`opened` there): it's up only while you point at it, so its rings turn and Herdr lays out the panel meanwhile. A test of a panel that's on screen all day has
    `dear` in `herdr-app/test/turning.mjs` say that none of its marks costs that: Home's did on 12/24, for a quarter of a core.
    Every mark turns by one clock, so where a turn starts can't be said, nor can it be held: what has to stop and go on needs a clock of its own,
    like the hills' (`tc-side/town-moves.js`).
  - **`spin` is the only motion that never stops and is cheap** (Herdr 0.1.21). Any `loop`, opacity too, draws its whole panel 30 times a second, and `frames`
    at each of its steps: a working ring that also faded took the window from a tenth of one core to over a third. `gpui-kit.d.ts` says `spin` runs at 30 a second
    too, and it's ten. Herdr's main branch had made `spin` in any view and an opacity `loop` on a plain icon or an empty filled box cheap by 12/21, and no other loop, so look again after an update: a soft ping
    round the ring of a step (tried 12/25, over twice the work of a ring that turns) could then be cheap. Judge motion by a recording at real size, never by frames.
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
    `shared/docs-open.js`). What `hear` runs only asks for a draw: it's still in the turn of the panel that told, with that one's
    `localStorage` and `props()`, and so are a sleep and a timer it starts. Docs did a press in the row over it that way for two hours,
    and a middle click on one tab closed all but the open one (2026-12-24).
  - **Herdr draws no mod while an edge is dragged**, only all of them once it's let go. A mod that's drawn at each step asked for it
    in its own `on_size_change`: ask only when the side that matters changed, since Herdr fits what's drawn to a new width by itself.
    A page whose draw needs the width takes it through `Widths` (`shared/widths.js`), once the edge holds still.
  - **What slides starts after the draw its press brings, and other writes wait for it**: `hush(ms)` as it starts and `hushed()` in
    whatever would write or draw meanwhile (`shared/quiet.js`), or a 200ms slide spends itself in two long frames.
  - **What a press brings in moves with the draw the press makes.** Herdr moves only what it drew before, so drawing something a step away and
    then again where it goes costs two whole draws before anything shows: 50 to 110ms on a long doc, which felt like lag. `arriving` in
    `shared/motion.js` keeps empty boxes standing where a page comes from, and the page goes in one. A shared write, which draws every
    panel, waits until the page is in (`comingIn` in tc-docs).
  - **An element Herdr already knows takes a new place one frame late**, with a policy of 1ms too. So a list drawn in its new order, each
    row set back to where it was, flashes the new order for a frame. Give what moves a new id for each trip, as `Slides` in
    `shared/slides.js` does, which slides rows between groups. A spring's bounce is a share of its trip: 1.5% is a pixel on a switch and
    5px on a row, so rows get none. The timings, one for each kind of motion, are at the top of `shared/motion.js`.
  - **The sidebar's fold has no motion on purpose** (tried 2026-12-24). Its new width lays out the page beside it again, which takes the
    frames the motion needs, so two dim ones were all that showed.
  - **A draw that takes over about 50ms is dropped without a word**, and the old picture stays, so a panel can look stuck while nothing
    fails. A virtual list runs its rows again on each frame of any scroll in its view, a list beside it included. Work that grows with
    the repo or the file goes in the load or the press, never in a draw.
  - **Starting a program is the slow part of a refresh**: about 1s for PowerShell or Node on a busy PC and 0.2s for git. Ask git one
    question that answers two, start what doesn't depend on the rest at the same time, and read a folder with `readdir` from
    `fs/promises`, which starts none. It reads only inside the home folder and calls a link to a folder a file.
    To have times too, `robocopy /L` lists a folder in a quarter of PowerShell's time (`tc-docs/listing.js`).
  - **What's slow to work out from a file is saved between starts** with the text it came from, and counts only while the file and the
    code that reads it are the same to the letter (`tc-docs/saved-docs.js`). So nothing old is ever shown, and nothing has to be corrected.
  - **The engine cuts a text without copying it**, so a short piece that's kept keeps all of the text it came from. Keep a hash or a copy
    instead (`copied` in `tc-docs/saved-docs.js`): that was 8 MB.
  - **Splitting a long text by a pattern takes about seven times as long** as one `replace` pass and then a split by a plain string.
  - **A window that isn't in front moves things at about 30 frames a second**, a private one included, so judge a motion there by how long a
    frame takes and not by how many there are.
- **A reload keeps what Herdr knew of an element with the same id**, so `on_size_change` stays quiet for one
  that's still as tall. A page that needs every size again puts something new in its id.
- **The Node tests stand in for Herdr without its layout or time limit, and with built-ins its
  engine lacks, like `Intl`.** So before a push,
  open the change in the window the way I'd meet it: a first open, before anything has been
  measured, and my real docs or a real repo, not only a short sample.
- **A test's folder comes from `tempFolder` in `herdr-app/test/temp-folder.mjs`**, which removes it again, and a
  stand-in for a program like `gh` from `nodeAs` in `node-as.mjs` there. Hand-made ones left 543 GB on my PC.
- **Herdr's border color is see-through.** A line drawn over another comes out stronger than
  a single one, so draw each edge the same number of times all the way around.
- **The other `herdr-app/mods` are Apache-2.0 copies of Herdr's own mods.** Keep each
  header's list of what tc changed current, since it is the license's notice
  and what resync diffs against. A badge change goes in
  `herdr-app/badge.mjs`, which `tc-side`'s spaces list and its agents' work run.

## The board on Home

Your requests show as a list, a board or a timeline, by the switch at their heading. `herdr-app do tc-docs.requests=board` (or `list`, `timeline` or `other`) picks one from outside, and `tc-docs.request=7` opens number 7 in whichever is up. The timeline (`asked-timeline.js`) has everything you asked by the hour you asked it, drawn with the list's own rows (`isTimed` in `home-asked.js`). An opened request is two parts, what you said and what came back, each under a line that names who speaks and when. The list, the board and the picks take those from `shared/two-parts.js`, and the Kitchen sink's `rows` sheet shows them.

The files are in `mods/tc-docs`:

- `board-view.js` draws any board from a source: its columns, and cards in one plain shape, `id`, `title`, `state`, `number`, `person`, `priority`, `kind`, `when`, `link`, `picture` and `note`. It knows nothing of what the work is.
- `board-strip.js` has how wide a column is, the room it keeps around its cards, and how the board goes sideways.
- `lane` in `shared/look.js` has the colors of a column and of the cards on it, each a step lighter than what it lies on. All columns are as tall as the tallest, so an empty one keeps its place.
- `asked-board.js` makes your requests into a source, with a column for each place one can stand, which are the list's groups (`GROUPS` in `asked-one.js`) by the same name and in the same order.
- `asked-landed.js` says what went live today that nobody asked for, which Finished has too, in the list and on the board. One that came from a request is only there as that request.
- `ticket-marks.js` draws what only a ticket has: its number, and how much it matters.
- `board-source.js` makes one out of what a command prints.
- `home-board.js` puts the board on Home, with the switch.

For a board with about 90 requests and a second list, run `node herdr-app/photos-demo.mjs board <folder>` on the folder of an open demo window.

### Another list on the board

A computer can have a second list of work there, like the tickets of a tracker. Name a command in `~/.config/tc/board.json`, which is outside the repo:

```json
{ "name": "Tickets", "command": ["node", "/home/you/bin/tickets.mjs"] }
```

The switch then has Tickets too. The command prints JSON, with its columns in their order and its cards:

```json
{
  "columns": [
    { "id": "todo", "name": "To do", "mark": "next" },
    { "id": "doing", "name": "In progress", "mark": "working" },
    { "id": "done", "name": "Done", "mark": "done" }
  ],
  "cards": [
    {
      "id": "41",
      "title": "Search finds nothing after a space at the end",
      "state": "todo",
      "number": "ABC-41",
      "person": "Sam",
      "priority": "Urgent",
      "kind": "Bug",
      "when": "2026-12-25T14:00:00Z",
      "link": "https://tickets.example.com/41",
      "note": "Two customers wrote about it this week."
    }
  ]
}
```

- A card needs `title` and `state`, a column's `id`. The rest is left out when it isn't known. `when` is when it last changed, and `picture` a picture in your home folder.
- `number` is what people call it by. It's at the top of its card, and with a `link` a press on it opens that.
- `priority` is one small mark at the card's foot, with its word on hover: a block for the likes of Urgent, Critical and P0, three bars for High, two for Medium, one for Low, and
  a flag for a word it doesn't know. The first two are bright. `LEVELS` in `ticket-marks.js` has the words.
- `mark` is `needs`, `working`, `waiting`, `next` or `done`, and goes without saying for a column that's none of them. Cards under `needs` are the brightest, and those under `done` the quietest and not counted.
- It runs as Home comes up and every 10 minutes while you're there, never while the page is drawn, and gets 28 seconds. `run-list.mjs` starts it, and at the limit ends it with everything it started. Its last answer is kept and shown with its age. When it fails, one quiet line says so, and Herdr's log has why.
- What it prints is data. It's only shown, a link opens only when it's `http` or `https`, and none of it goes to an agent or through a shell. Resting on a link asks for its title (`link-title.mjs`), with the address as one argument. The command runs as it's written, with no shell, so put a token where that program looks for one and never in this file.
- A board has room for 500 cards in 12 columns. Past 500 the line beside the name says how many of them it shows. An answer of over 2 million letters isn't read, and Herdr's log says so.
- With no file nothing runs, and the switch is List and Board.

No tracker is named in this repo, and no adapter for one belongs in it.

## The report on a pull request

Changes shows one screen that explains a pull request: what it does, how risky it is and why, and a map of its parts. A session writes the words, and nothing starts one until you press **Write a report**.

- `plugins/tc/skills/tldr/references/report.md` says how to write it. `report.mjs` beside that skill gives the session git's own list of files, and keeps its report only once it passes.
- `shared/report-file.js` is the file's shape and its checks: every changed file is in one part or left out, and the counts are git's. The script and the panel both use it, so a report that no longer matches says why and leaves the list of files up. It also says which parts later commits touched.
- `mods/tc-changes/report-view.js` draws it as items of Reader's page, and `report-map.js` works out the map.
- Reports are in `~/.local/state/tldr/reports/`, one for each pull request.
- While its session waits for you, the page says so in place of "Writing the report" (`STUCK` in `report-view.js`). At a question Claude Code asks before the first turn, like the one about a repo's `.mcp.json`, Herdr has no status for a session and leaves it out of `agents()`, so `isHeldUp` in `shared/waiting.js` tells it by its silence. Nothing answers that question but you.

## The type check

**`.github/type-check.sh` checks the code of every panel and `shared/` against each other and against Herdr**, in under a second. It finds a name nobody has, an
option left out that has no default, an argument left out of one of Herdr's functions, words compared with a number. An argument left out of one of our own passes,
since plain JavaScript lets any be, unless `@param` says what it takes. `run-tests.sh changed` and GitHub run it too, and every file is clean, so an error is new, or came with an
update of Herdr.

- **Herdr's types come from the Herdr that's installed**, written again each time, into `herdr-app/types/`, which git ignores. With none installed it's the
  newest release, on Linux only. Where that one finds errors and is newer than `cloned_from.version` in our `mod.json`s, GitHub checks against that version too, and
  only warns when it has none: they came with the release. An installed Herdr's errors always fail. What those types leave out or get wrong is in `herdr-app/own.d.ts`, and so is what each key of the shared state holds.
  To look something up, the installed ones are at `~/.config/herdr-app/gpui-kit.d.ts`, what a page draws with, and `herdr.d.ts` beside it, what it asks of the app, so never search the disk for them. Where Herdr isn't installed, as in a cloud session, `.github/type-check.sh types` writes the first to `herdr-app/types/`.
- **A class says what it holds in its constructor**, one plain line each, also for what only comes later: `this.dayFacts = undefined; // Made with the first draw.`
  `Object.assign(this, { … })` hides it from the check. `undefined` is what an unset one was anyway, while `null` can differ, since a default only stands in for
  `undefined`. Don't declare it as a class field: that runs after the parent's constructor and wipes what it set.
- **Types are JSDoc, where the check can't work it out**: `/** @type {Map<string, number>} */` over a line, or before one parameter. An option that can be left
  out has a default in the braces, `{ note = "", clear = null }`, and a default callback names what it's given: `moved = (_cx) => {}`.
- **Never quiet an error** with `any`, a cast or a comment that ignores it. Each is a mistake, or something the code doesn't say yet.
- **A new panel goes in `rootDirs` of `herdr-app/tsconfig.json`**, or its `./shared/` isn't found.
- `parts/tc-parts` isn't checked, since its imports are of folders it only has while its pictures are taken. Tests and scripts (`.mjs`) aren't either.

## In a cloud session

A cloud session has no screen and no graphics card, and Herdr draws there all the same (0.1.21, tried 2026-12-25). `herdr-app/cloud.sh` gets it ready:

- **`herdr-app/cloud.sh pictures <folder>`** saves Home, Docs, Changes, Activity and Analytics on the made-up data, dark and light. From an empty session that took 42 seconds on
  2026-12-25: 4 for the packages, 3 for Herdr, 5 for the panels, and the rest for the pictures. The first was there after 19. Later calls take
  about half a minute.
- **Anything else goes after it**, like `herdr-app/cloud.sh node herdr-app/win.mjs --demo "do tc-docs.page=home" "click 440,34" "shot a.png" close`,
  or `herdr-app/cloud.sh herdr-app/photos.sh after home`. Every step of `win.mjs` works there but `ctrl-move` and
  `ctrl-click`, which say so: Herdr doesn't see Ctrl held with the pointer there. The windows share one pointer, so
  drive one at a time. Files and git load slower than on a PC, so put a `still` before a shot of something that says it's loading.
- **What it does, once each**: installs Mesa's Vulkan driver that draws on the processor, Xvfb and xdotool, and Herdr from its own installer; starts a virtual
  screen; and builds a Herdr home from this checkout's panels in `~/.local/state/herdr-cloud`, a new one after each edit to them. It never touches `~/.config/herdr-app`, a core of yours, or a
  screen it didn't start.
- **It needs the network** to `releases.herdr.dev`, for Herdr and its core, and to Ubuntu's `archive.ubuntu.com` and `security.ubuntu.com`. Nothing comes from GitHub.
  The environment has to allow the first one by name. Where it doesn't, `cloud.sh` stops with `herdr failed` and a 403, as on 2026-12-25. Report that
  and go on with the rest. Never make or change an environment for it, since that stops and waits for the owner.
- **To have it ready before a session starts**, the environment's setup script can run `herdr-app/cloud.sh` in its clone of this repo, about 20 seconds. Nobody
  has tried that yet. The screen wouldn't outlive it, and the next call starts one in under a second.
- **Trust there**: layout, colors, fonts, icons, words, light and dark, clicks, hovering, scrolling, typing, sizes, and nearly every test.
- **Three kinds of test fail there on code that's fine**, each for something of the session's own. `push-watch*.test.sh` pass with
  `env -u GIT_CONFIG_COUNT` before them, since the session's git settings send their made-up remote to GitHub. `install-mods.test.sh` needs Node 24, which
  is in `/opt/node24/bin`. And one case of `docs-backup-later.test.mjs` fails for root, who can read any file.
- **Don't trust there**: how smooth or fast it feels, since the processor draws what a graphics card does on a PC. `stress.mjs` runs there and its
  comparison with main holds, since both are timed in the same window. Its limits don't: `--pointer` called three screens over on code no
  panel of which had changed, and main's came out the same.
- **The hills at the sidebar's bottom** draw there too, in a window tall enough for them, like `size 1920x2160`.
- **What is still looked at on a PC**: how Windows or a Mac does something, like the title bar, the clipboard or a notification. The time there is UTC.

## Customizing

A copy of this repo, like the work fork, changes the panels in one file of its own, `herdr-app/custom.js`, and never in ours, so a
sync has nothing to clash with. This repo has no such file, and without it nothing is different. Commit it and run
`./install.sh`: the installer copies what it says into each panel, and a `WARN` line names anything it couldn't use, with the line
number when the file itself is broken. What it couldn't use is left out, and the rest still counts. With
a file that can't be read at all, or a pattern Herdr can't read, the panels stay as they are here.

```js
export default {
  // A kind of doc of your own, found by a word in its title, file or folder name. It's looked for before ours.
  kinds: [{ name: "Runbook", color: "lime", when: /runbook/i }],
  // Sections you don't want.
  hide: { sidebar: ["activity"], home: ["commits"] },
  // A panel of your own in the sidebar, by its folder's name.
  panels: [{ mod: "my-queue", at: "bottom", height: 160 }],
};
```

Every part can be left out. To change something:

- **A doc kind:** `kinds`. The colors are lime, green, yellow, purple, teal and gray, and lime is the one no kind of ours has. `many` is its plural where an s isn't enough.
- **A section you don't want:** `hide`. In the sidebar: `cloud`, `reviews`, `prs` (your pull requests), `pushes` (failed pushes), `folder`
  (not pushed yet), `activity`. On Home: `home` of
  `HIDES` in `custom.mjs` has the names, like `asked` (your requests) or `loose` (work with no agent). What needs you and the agents always show, and Spaces once there are two or another computer.
- **A panel of your own:** a folder `herdr-app/mods/<name>` with a `main.js` and a `mod.json` of `{ "place": "none" }`, then its name
  in `panels`. A name that doesn't start with `tc-` never meets one of ours. It can import from `./shared/` as ours do, so
  it looks like the rest, and it's hidden while the sidebar is folded.
  With Pane gaps on, put what it draws in `sidePanel` from `./shared/frame.js`, at its `y` in the window, and it's part of the sidebar's raised panel; without, it goes from edge to edge.
- **Colors:** a theme file of its own in `herdr-app/themes`, picked under Settings > Look. The search offers only the ones this repo has.
- **What a month may cost:** `herdr-app do "tc-docs.budget=300 month"`, kept on each computer.
- **Where pages open:** the button at a page's top right, kept on each computer.

Anything else is a change to our code, so it's better made here and synced (`docs/upstream.md`). `custom.mjs` reads the file, and
its test holds the names above to the ones the panels have.
