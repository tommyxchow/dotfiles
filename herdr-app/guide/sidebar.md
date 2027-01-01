# The sidebar

Its sections, their room and order, the rings and the card at its foot, and how it folds. A page of [Herdr's guide](../../docs/herdr-ui.md).

## Sections and their room

- **No section takes more of the sidebar than it needs**: each shows a few rows however short the window is (`MOST` in `tc-side/sections.js`, five, and seven of Activity),
  and what's left of a taller one goes a row at a time to the list that has the fewest (`tc-side/room.js`). What failed or waits for me is in
  sight whatever that says, `needsYou` there, and a list I opened with "Show 15 more" takes no room from the others. For another number, change `MOST`.
- **By priority an agent's row holds its place**, by one rule, `tc-side/calm-order.js`: those at work or waiting stand as they were started, one goes up
  the moment it needs you or went wrong, and down once it has been finished for 30 seconds. Its waits are the numbers at the top of that file, with what
  they were picked from. The keys go by the same order, and so do the pages (`forHome` in `agents.js`).
- **No row has its heading's icon again** (Tommy, 12/28: "just have that same cloud icon, so it seems redundant there"): a row's icon says what sets it apart
  from the next, like its kind or its animal, and where its mark would be the heading's it has the commit dot (`rowMark` in `tc-side/sections.js`). The Kitchen sink finds one that does.
- **A filled button at a heading's end is as far from the panel's side as from its top** (Tommy, 12/31: "the gap spacing to the right of the use all
  recommended button is weird"). Since 12/31 it ends on the line all rows end on with Pane gaps on, as the row with the pages is over it, and with them off it still goes 5 past it, 11 from both edges (`headPast` in `tc-side/inbox.js`).
- **Unfolding opens no card**: a row that slides in under a pointer that hasn't moved waits for it to move (`sweeps` in `shared/hover-card.js`).

## To review, Your PRs and the cloud

- **"To review" lists pull requests that ask for you or your team**, in the sidebar and on Home, from
  every GitHub `gh` is signed in to. `reviews.mjs` in `tc-side` asks for both lists together every two minutes.
  `reviews.js` keeps each list's last answer. It says once under To review when a list has been missing for 15 minutes.
  A sign-out shows at once and stays until the server answers again or you dismiss it.
  The newest request comes first. GitHub can sort the search by when a pull opened, so each list starts with the newest 20 and the sidebar orders those by when you or your team were asked. With `byHand`, it reads the remaining pages of requests for you by name too, since automatic requests can fill the first page.
  `~/.config/tc/reviews.json` is optional. For example, `{"repos":["example/shop"],"byHand":true,"added":"chat.json"}` keeps only requests for you by name in that repo, leaving out automatic code owner requests. Omit `repos` for all repos.
  With more than one server, include the host, as in `git.example.com/example/shop`. An entry without a host stays on this computer and logs a warning.
  `added` can name a JSON file beside it, or hold that list itself. For a request in chat a session can write
  `[{"pr":"https://github.com/example/shop/pull/7","at":"2026-12-03T12:00:00Z","why":"Check the totals"}]`.
  The card gives the reason. The request leaves the list once you review the latest commit or the pull closes or merges.
  Only signed-in servers are asked. A missing chat file starts empty. A broken file keeps the last good To review list while Your PRs still updates. A chat request GitHub can't find is logged and skipped.
  `shared/review-card.js` has the row's words and the card for both places. A GitHub Enterprise
  Server can be behind github.com, so check a new field against the schema `reviews.mjs` names. To try it, put a stand-in for that
  script in the private window's copy: `node herdr-app/photos-demo.mjs reviews heavy > <dir>/home/mods/tc-side/reviews.mjs`.
- **"Your PRs" lists your open pull requests even in repos you haven't opened here.** Each server gives the 100 most recently updated.
  `Pipeline` in `tc-side/pipeline.js` keeps the checkout's richer details where it has them, including which session has the work.
  It checks local work every minute. All windows share GitHub's answer for five minutes in `~/.cache/tc/pipeline`.
  A finished turn or a change to a remote branch here asks again early. A turn stays due until its repo answers. After a remote branch changes, and while CI runs, the answer lasts one minute. For a week after the last session here or in the cloud, the repo is checked every five minutes.
  The last updated comes first, whatever its kind, repo or state, here and on Home (`newest` in `tc-side/work.js`). With more than fit, one you have to act on stays in sight at the place its time gives it. While the pointer is on the rows an update moves none of them, for up to 30 seconds.
  Each row ends in the time since its last update. A draft's scope shows when scopes differ and there's room.
  Hover over the row, or the age on Home, for how long it's been open too. If the head commit is newer than the requests for changes and CI hasn't failed, the PR waits for another review.
  To put a PR aside, a session can write `~/.config/tc/parked.json`, a list like
  `[{"pr":"https://github.com/example/shop/pull/7","sha":"1234567890abcdef1234567890abcdef12345678","why":"Wait for translations"}]`.
  It stays grey at the end, out of the count, until the head changes or the entry goes. A broken list keeps the previous one. Removing the file clears it.
  Outside those lists it leaves out drafts untouched for over 90 days. Ready pull requests have no age limit.
  "Hide shop's pull requests" on a row's right click puts a repo away. Right-click a PR, "Your PRs"
  or an empty spot under the Inbox for "Show shop's pull requests", since the section goes with its last repo. The hidden ones are a plain list of names in `~/.local/state/herdr-hidden-repos.json`, like `["billing", "me/old-shop"]`, which a session
  can write too (`shared/hidden-repos.js`). A menu's work ends as it closes, so the sidebar writes that file. A session in a hidden repo
  still shows its own pull request on its row.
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
- **A push or a pull request CI failed is said and acted on from one place**, `shared/failures.js`, and drawn by `shared/failure-view.js`: who has it, Fix it, Dismiss with its Undo, and why it failed. A new place that shows one takes those. Fix it gives it to the session that pushed it, else HQ, else a new session in the repo. A failed send can be tried again. A successful handoff stays with that run for a year, even after the session closes. A new run starts afresh. A failure at least two days old or one whose log says the runner disconnected explains that in place of Fix it. A failure on a branch with no folder here never shows, unless the session that pushed it is open. `photos-demo.mjs` has a made-up push and pull request that failed.

## The rings and the card at its foot

- **The three rings at the sidebar's foot are `usage-foot.js` in `tc-side`, and `machine.mjs` reads the computer for them.** `meters.js` draws one: a ring around a 12px icon,
  a pixel to a line. The first is the Claude limit nearest its end, off the sessions' labels, and with no limits the budget as Home last counted it, or not there with neither. CPU is the share of
  time the cores weren't idle, never Windows' "Processor Utility", which reads near 100% on a PC that only runs fast. Every window shares one reading in
  `~/.local/state/herdr-machine.json`, taken every 10 seconds and by none that can't be seen. `HIGH` says from where each turns amber.
  Beside each is its number, and its name too, where that fits past the computer's button (`fit`), so narrower the names go first and then the numbers. With one computer that button is only an icon,
  and the names show at the widths the sidebar is kept at. With another added it has a name and an arrow again, and then, with all three
  rings, the numbers show from 421px and the names not at all, since they would need 536 and the sidebar stops at 480. Without a Claude limit there are two rings, and the names show from 415px.
  They stand right on the ground of the hills, or with those folded away on the sidebar's own color, with no bar of their own, so no corner has to fit in the panel's. `FOOT_IN` is how far in,
  which has the computer's icon under the lists' ones. Their ink is white or black by the ground of the hour, and each color goes as far toward that as it takes (`onGround`), lit too: a test
  holds every word at 4.5:1 and every ring at 3:1 over the ground of each season and hour. What opens over them has the theme's own colors.
  **There are two things to point at, Claude's ring and the computer's two**, each with one card over its middle and inside the sidebar (`amid` in `hover-card.js`). CPU and RAM are one control,
  with the room between them, folded too: they light up as one shape, and from one to the other nothing closes, opens or moves. Tommy, 12/28: "It should be one unit ... they're basically
  the same tooltip". Claude's card has only the plan: each limit, when it resets, where it ends and the budget, and nothing is read for it.
  The computer's card alone has the rest: GPU, disk, network and what's at work. Those come from `vitals.mjs`, asked again about every three seconds and only while
  the card is up in a window that can be seen, and a reading that changes nothing draws nothing. As it opens, `vitals.mjs quick` asks beside the first one for what needs no
  second look: RAM, disk and GPU. The card has its full height at once, with the last numbers if they're under five minutes old, dimmed until the new ones are in, or else bars.
  **Each reading draws it once, and only digits change** (`usage-past.js`): a number that changes is up against an edge, its unit or its own word, a speed keeps its unit until it's under a tenth of it,
  and a program keeps its place until one at least twice as busy needs it. What goes up and down by the second, CPU and the network, is a graph of the last minute, and what fills up is a bar.
  The graphs are only of readings taken anyway, kept in memory: CPU's has the rings' ones from before the card opened, and the network's starts with it. Each goes up to its own most, which is said under it.
  Beside each part is which one it is, "Ryzen 7 7800X3D". `parts.mjs` finds that out once a day as the card opens, never in a reading, and one it can't find says nothing.
  **The disk warns by the room that's left**, amber under 30 GB and red under 15 (`disk-room.js`), since 90% of a big disk still leaves weeks. Under it is what the agents' files take
  and how that changed in a week, from the last daily count (`disk-days.mjs`, written by `disk-care`). A computer with no count yet has no such line.
  Under CPU, your sessions are one line, with all that Herdr's core started, and count in no other. The rest go by a plain name: `program-names.mjs` has the list to add to, and one that
  isn't in it is called what it says it is, asked for in the reading after it first showed up. "Commands that just ended" is the CPU's time that no program still running explains, which on a PC full of tests is
  often the most of all: a burst of `git` takes it from 20% to 41%.
  "Everything else" is what's left of the number above, so the lines add up to it.
  Each part has one color in its ring, icon, bar and graph (`color` in `usage-foot.js`), mixed from the theme's terminal colors so any theme has them, and none is the amber of nearly full.
  Neither list in it grows while it's up: it has the room it opened with. What a computer can't say has no line. On a Mac the GPU's heat and watts need `macmon`
  (`brew install macmon`), and Windows gives CPU heat only through a driver, so it isn't there.
  The list of machines and Settings beside them are Herdr's, copied in `footer` (`main.js`), so take its changes there.
- **The sessions in the computer's card are `heavy-sessions.js`**, read only as it opens. "Finished" there is `finish.mjs`'s word, as on "Close finished", and its short reasons are beside the long ones in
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

## Folded

- **Folded, the middle is for who needs you, and the rest stands at the two ends.** The pages are at the top, then the spaces' letters if there are two. The Inbox's red number comes next, with the animal of each session that waits on you under it in the same red shape (`shared/askers.js`), which grows down into the empty middle. The agents' counts and the sections stand on the rings at the foot. So nothing else moves as somebody comes or goes, and an empty middle with a check means nobody needs you. Each session is there once, keeps its place as others are answered, and a new one comes last. Seven at most, or as many as fit once the counts have all their room, then how many more. Resting on one lights its rows in the Inbox's list, and a press does what a press on its first row does: goes to where it stopped, or opens its question. **That shape is the only red there**: the cloud's cell and the Agents page say nothing of who needs you while it's folded, and what failed has its own color.
- **The folded sidebar's sizes are in `shared/folded.js`**: one cell, a taller one for an icon with its number under it, one gap between groups, and the two blocks that are another height with it folded. **Every icon there is 16px on the strip's middle line**, so nothing moves sideways as a count comes or goes, and everything you point at answers after `PEEK_MS`, by a tooltip or, where there's a list, by the list with its name at the top. A press goes to the whole of it: the page, or the open sidebar at that section. The Inbox's keeps its list open, since you answer in it. In a window too short for numbers under the icons they're at the icons' corners. The agents' counts are one group and the cells of the sections, like To review, the next, both at the foot. Activity has no cell there: its page's button is the one clock, and opens the section's list (`shared/strip-list.js`). The spaces, when there are two, bring the gap under them, so what isn't there takes no room. They scroll when the window is short, once the cells under them stand as close as 24px, and those only stand closer still, then scroll. **What the open sidebar shows or opens has a place folded too**: pointing at a cell opens its section's own rows in a card beside the strip (`rail.js`, `sections.inCard`), and a row there opens the card it has in the open sidebar, beside that one (`standIn` in `shared/hover-card.js`). It's the one place a card opens a second one, since the list stands in for the sidebar, and pointing back at the list closes only that card. The foot has all three rings with their numbers, and in a window under 694 tall (726 on a Mac, for the button it has there) the pages' cells get closer, and under 658 (690) only the ring furthest over is there (`ringsFit`). `resizeSidebar` asks for those blocks along with the width, and `tc-side` draws its lists itself in the draw that folds, or each would be a frame behind.
- **The folded sidebar says what the open one does** (Tommy, 12/28: "make sure our collapse sidebar mode is all updated throughout this, and make sure it's always updated accordingly"). Its lists are drawn by the same code (`agentsCard` in `tc-side/main.js`, `inCard` in `sections.js`, `heading` in `inbox.js`), so a change goes there once. Look at both before it's live, with a row's own card beside the list. A test compares the two.
  `rail.test.mjs` accounts for every section and work state. These are the differences to keep:
  - **Inbox** counts only what needs you. Its check, warning or tray still opens quiet rows, including picks, Set aside, Decided and Reads.
  - **Picks** keep a still ring in the card because the turning rings are drawn over the open list.
  - **Spaces** use letters because names need more width. Rest on one for its name.
  - **Agents** count states to fit the strip. The card opens every group so a saved fold can never hide a session there.
  - **Needs you** counts in the Inbox once, with the animals of who it is under the number. HQ leads the card outside the counts because it runs the others.
  - **Nothing new** has a number only when no busier state has one. Up next has no session yet.
  - **Hills** need the full width. The same agents are in the card.
  - **Change dots** stay on the rail marks for Inbox, Spaces and Agents. Leave them off the headings inside cards so one change card never opens inside another.
  - **Usage and load** lose their names first, then all but the fullest ring in a short window, to keep the controls in reach. That one opens a card with both parts, the plan and the computer.
- **What's next sets the room, and no section sets one of its own** (`tc-side/parts.js`): a heading is `ROW` tall with `HEADING_BOTTOM` under it, open or folded. `underRows` is the room under the last row of anything open, which folds away with the rows: 16 before another heading, and no more than a folded heading has before a line or the sidebar's end, so a line has the same room over it as under it, measured from the letters. So a heading never moves when you press it, folded ones stand close, and open ones have air. `test/spacing.mjs` presses every heading and adds both up, and the Kitchen sink measures them in the real window. Three things stand apart on purpose: a section's own heading, which has a line over it; an answer that waits for its Send, which stays in sight under a closed Decided; and the Inbox's lines for older and other places, which are rows.
- **A folded group of agents has the animals of those its number counts at its right end**, and so have Agents, Cloud, Spaces and Pinned (`all` in `foldedSays`). Its card lists everyone, as wide as the longest name needs. In a short window the rows get closer first, and then it scrolls: a card never ends in how many more.
- **The Inbox says how many it hides**: "2 more" on a line its list fades into (`moreLine` in `inbox.js`, `goesOn` of `scrollBar`), counting only what the number in its heading counts, once a name is under the end. It goes as you scroll there. It never takes room from the list, so nothing moves.
- **Any other folded section says at its right end the one thing it would be opened for** (`foldedSays` in `shared/folded-says.js`): who needs them or what failed, else who's at work by their figures, else the newest one's name, and nothing when none of that is worth it. It never repeats the count or the name, and gives way before either is cut (`headRoom` in `tc-side/parts.js`). Each part keeps what its rows come to beside its rows, in a `worth` of its own. The rows are only read while it's folded, and it fades with the fold's own draws. Decided and the hills say nothing: an answer you gave asks for nothing, and the hills are a picture.
