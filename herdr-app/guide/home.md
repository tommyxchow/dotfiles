# Home and Agents

The two pages about today: what each section is and which file draws it. A page of [Herdr's guide](../../docs/herdr-ui.md).

## What's on them

- **Its Home and Agents parts**: `home-page.js` lists what Home shows and the three ways Agents has, cards, steps or a table (`home-table.js`),
  `home-style.js` holds the sizes that shape a section, how many rows each list has by the page's height, and the
  charts' colors, and each `home-<name>.js` draws one of them or a few that go together. The largest is `home-asked.js` (Your requests, which HQ or a session keeps with `activity ask`, in the groups of `GROUPS` in `asked-one.js`, which are the board's columns too but for "New since you looked": what's new leads Finished there; one starts open when it needs you or holds something new to you, and `ByHand` keeps what you opened or closed, where one you closed opens again only for something that wasn't in it then, `staysShut` in `shared/stays-shut.js`, as the Inbox and the groups under Agents do too; how many each shows is `ROWS.asked` in `home-style.js`), with `home-board.js` (the same requests as a board, and the switch), `asked-one.js` (one request, all it says and does, which the list and the board share), `asked-landed.js` (what went live today that nobody asked for, under Finished with your requests) and `asked-pictures.js` (the picture an open one shows). `SECTIONS` says
  where each section goes, so that's where one is moved or taken out. The narrow column's sit two abreast on a narrower page, half of them each, and with none in it the wide one has the whole page.
  `commits.mjs` reads your commits by day and repo, and `home-grid.js` turns them into the weeks of squares.
  An agent's card, on the Agents page, says
  what it's for, what it's doing, what it finished last and its step, and is as tall as that takes or as the one beside it. Its animal
  does its move twice as it comes to a step, and then holds still (`characters.js`). Home has each agent once: `home-hq.js` stands them in a landscape like the sidebar's hills, the five steps as places along it,
  with every session at the step its work is at and what it's doing under its name, HQ at the left end, what's ready but not pushed under "To ship", and those with no known steps under "Other".
  Each step has a mark of its own on the land, a plan on a board, a house's frame, a lookout, a gate, crates and a boat, so one with nobody is still a place and not an empty line. They stand the way
  that's least tall (`laidIn`): beside each other, in rows, or wrapped like words. All of it is one landscape with no box around it (`home-land.js`): the first row has the sky, the firs and, at its right end, the bay with San Francisco behind it, as the sidebar has it (`tc-side/town-city.js` for both), and each row
  is a ridge with the names on the ground under it, which goes all the way into the page's own color before the next: ground of one tone behind the words was a gray card again. It comes out of the page at its top and sides, and in a narrow pane it goes from edge to edge.
  A row nobody speaks in is as low as its names, and one with nobody lower still (`tallOf`). A press on the land goes to HQ. HQ's dragon is a little over the grass with its shadow under it, and so is an eagle at work (`isFlying` in `shared/worn.js`).
  Whoever swims is in a pond of its own, with its body behind the water's near half, and a seal or a penguin stands beside one (`ponds` in `home-land.js`). The light on them moves only while someone works, and is drawn
  over the page's parts like its rings (`glint` in `home-rings.js`), where it costs next to nothing.
  The land is pictures, drawn by `land-pictures.mjs` and `steps-land.mjs` through `node herdr-app/draw-sky.mjs` with the colors the sidebar's hills have, darker by day, since words lie on it.
  A light window always shows day. A dark one follows the sidebar through dawn, day, dusk and night (`shared/sky.js`) on Home's usual minute update.
  The stars are part of the picture, so they stand still.
  A session in the cloud stands there too, on the step its note says, with the cloud after its name (`home-cloud.js`). One with no note is only counted beside the heading, "2 more in the cloud, no step yet",
  unless it needs you. A press opens it as its row in the sidebar does, and one that needs you stays red after. What Home knows of them is what the sidebar told it.
  One whose question is on a card at the top only says it waits. Over the side column `home-numbers.js` has Today, a heading that opens that doc, under it what that page is headed with (`lineOf` in `today-front.js`: the headline, or what happened while you were away until you have read it, and nothing when it would only be a count, which the picture has), and the day as a picture: a line from midnight to midnight, a brick over it for each thing that went live and one under it for each you decided, in the hour it was. How tall a brick is goes by the fullest hour of today or of a usual day (`bricksIn`), so the tallest hour is always the fullest. A line stands at now, and the hours after it have a usual day's as empty bricks. Pointing at an hour says what it had, and a press opens that in Activity, or Today for an hour with nothing in it. Then up to four numbers, each over what's usual and two with the color of what they count in the picture, and each opens its page. `home-day.js` counts it all: usual is the middle one of the six days before by the same time of day, and with fewer than three it isn't said. It's as tall on every day, so nothing under it moves (`DAY` in `home-style.js`), but for a headline of three lines or a day with none.
  On the requests board, Today goes under the board. Beside the heading it says where the line is from: “While you were away”, or “The biggest so far” for a story, so one isn't taken for all the day came to. A page with no side column has the same heading and line under what needs you (`dayLine`), and no picture. Two other looks lost on 12/28 (1071): Today across the whole top pushed what needs you 230px down, and the lead story's picture in place of the hours couldn't be read that small. `home-opened.js` is the card that opens from either. The card that opens on it, and every hover card about an agent,
  holds only whole things: whole sentences of what it said last, the whole of the picture it saved, and no code. `home-looks.js` keeps the CI
  run an agent waits on for that card, and `look.mjs` asks GitHub for it only while the card is open. A press on the picture opens the one it
  was saved with, big (`opens` in `shared/saved-picture.js`).
  Under Today `home-repos.js` has Where things stand: a line for each project with something to say (`standing`), which is when it needs you, someone is at work there, its last push failed this week, or it had a commit or a push today, where a day ends at 5am. The quiet ones are names in one last line. The squares of a line's week have the greens of Commits, by the same scale (`shadesOf` in `home-grid.js`).
  `home-pictures.js` finds the picture an agent saved for its card, in `card/` in a folder of its own, which `picture.mjs`
  writes from a `card` line in its list. The card at rest shows the whole of it too, smaller, and never with words over it. It's only ever the agent's own finished work (`after` and `by` in `card.json`), in one frame that's the same on every card, filled with the photo's own edge color (`framed`). They work out no agent or Inbox facts themselves: `tc-side` shares what its lists show under the two keys in
  `shared/home-data.js`, so Home and the sidebar can't disagree. Rows the open sidebar has in sight aren't said again there:
  it shares their ids as `listed`, and `sidebarOpen` in `home-page.js` looks whether it's open. The plan's use isn't on Home:
  the card over the rings at the sidebar's foot has its bars (`shared/limit-bars.js`), read from each session's `limits` label. On a plan with no such windows,
  `herdr-app do "tc-docs.budget=300 month"` sets a month's dollars, `tc-docs.budget=300 500 month` what you aim for and the
  limit past it, `tc-docs.budget=250` a week's, and `tc-docs.budget=0` clears it. The spending comes from `token-spend --json`,
  so it's this computer's Claude Code at list prices, and its pace counts Monday to Friday. `home-facts.js` still counts it while a page is on screen, for the ring.
  `shared/usage.js` works out how each bar stands and what it says.
  Every list's words start under its heading, with the mark of a line out in the margin (`ASK_WORDS` in `home-style.js`).
  Your requests leaves out one a card at the top asks already: the Inbox says which those are (`carded` in `inbox.js`), so the headline's number and the list go by one answer. What's left of that number is under "Also needs you" there, and with no card at the top under "Needs you" (`needsName` in `asked-one.js`). The rest that need you are rows there too (`request-rows.js`), and what you settle in either place goes through `shared/asked-settled.js`, so both show it at once with the same Undo.
  What you picked keeps a line in the Inbox and on Home while its work runs. `shared/picked.js` says how that's known and when the line goes, `shared/pick-rows.js` draws it, and the Inbox alone works it out (`picks.js`) and tells Home. A pick or a request counts as being
  worked on only while its session is at work, here or in the cloud (`shared/at-work.js`), and stays so for three minutes after its last turn, so none hops between two lines. The others are "waiting their turn". One a push named by number and letter, like "456a", is done whatever its request's mark says, and so is one whose next step is yours. One that waits for something says "Parked" with what (`standsAt`).
  "it says 8 pics being worked on, but it says only 3 are in progress" (Tommy, 12/25).
  A request that needs you is done the same way in both: `shared/request-do.js` says what its one press starts and when it says "I've done it", `shared/request-parts.js` draws the steps and the words, and `tc-side/did.js` tells whoever asked to check it, with what you typed along with the press marked as your own words.

## Facts Home shares

- **"You can go"** on Home and in HQ's row is one rule, `shared/leave.js`. HQ's `hq-wait.sh` writes which sessions it listens
  for to `~/.local/state/hq/can-go.json`, and each draw holds that against the live ones, so whatever the file didn't expect takes the
  words away. With no HQ nothing is said. The optional `next` in that file adds what to see and why for up to an hour, until that work ships or closes. The estimate needs a future cutoff in `until`, in Unix seconds. A finished wait with nobody at work points to Activity.
  Pressing the advice opens the same autopilot card here and in either sidebar. It sends HQ a message through `shared/deliver.js`. Only the Inbox's read of HQ's `autopilot` file changes the mode. The request stays visible if the advice disappears. After three minutes you can press again. If the panel lost track of delivery it checks for the message before sending again.
  To see it in a private window, write those files there with the sessions' addresses.
- **What shipped** is one list, `shared/shipped.js`, for the count in HQ's row and its card (`tc-side/shipped-card.js`)
  and the parade, so no two can disagree. It counts a change once however many sessions closed on it, and Activity's filter for what shipped lists the same.
- **The card behind the number and rocket** in HQ's row says what's new for you: how many of the things you asked for went live, up to four of them, the
  newest that has a picture first with it, a line to Home for any more of yours, and one to Activity for the rest of the day's changes. With no HQ there's no such card. Which change came of
  which request is `shared/landed.js`, for Home's cards too, and where a change was is the place Activity has for it. A line has the dot of what's new
  when it went live since the card was last open.
- **A day with more than yesterday** has a rocket at the right of that card's first line, which goes up as the card opens, and again at a press on it.
- **A count of today comes from one place, wherever it shows**: `decidedOn` and `docsOn` in `shared/today.js`, `shippedOn` in `shared/shipped.js`. The log counts entries, and one of those can hold twenty answers or say again what another said, so a panel that counted for itself said 107 decided beside another that said 102. The log works out its `decisions` once as it is read (`activity-view.js`), since a draw has no time for it.
- **A small request is one quiet line, by `shared/small.js`**, whatever its lane: an answer, or a chore that shipped and wrote nothing. Two or more on a day are one line at its end, on Home and in Activity.
  One that's news keeps its own row until it was seen, and every count still has them all.
