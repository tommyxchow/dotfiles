# The pages, and what they all have

How Home, Agents, Docs, Activity and Analytics open and move, and loading, scrolling, pasting and projects on any of them. A page of [Herdr's guide](../../docs/herdr-ui.md).

## The five pages

- **A page never hides a row because the sidebar shows it.** Folding, opening or scrolling the sidebar leaves the page's lists alone.
- **`tc-docs` is ours from scratch, so nothing in Herdr replaces it.** It is Home,
  Agents, Docs, Activity and Analytics, each up at most once in a tab, on any side of a session or of each other, and one alone changes in place.
  `shared/pages.js` lists the five and knows which one each pane shows, `page-buttons.js` draws the five buttons that open them (`nav-button.js` is the button, for Files and Changes too), in the sidebar's top row
  or, folded or very narrow, under it, and `open-page.js` opens a page or a doc from
  anywhere, moves it, and closes it. The one row over a page is `shared/page-bar.js`: the page says what's in it (`bar()`),
  `tc-pane` draws it in the header Herdr puts over each pane of a split, the page itself where it's alone in its tab (`PageRow`), and its buttons send that page `tc-docs.to=<pane> press=<command>`. At its left are Back, Forward, the way Home (not on Home) and the page's name with an arrow beside it, two presses in one shape. The name goes to that page's own front (`frontSays` and `toFront` in `main.js`): all docs from a doc, today from another day of Activity, or the top of a page that's scrolled. Once that's up it opens the menu of pages, as the arrow always does, but never for the second press of a double click. Forward shows only while there's something ahead, and what's after it makes room, so there's no hole beside Back. Nothing may move under the pointer, so that happens at once only under a press on Back, and otherwise once the pointer is off the row (`forward` in `shared/page-bar.js`). The tabs are as wide either way. In a narrow row Forward goes first, then the word turns to its icon, then the way Home goes (`fitsIn`). Home's has a search box in its middle (`finds`), a door to `tc-search` and none of its own, and in a narrow pane its icon.
  Every page on screen hears a command, so one without `to=` goes to the page that can do it, or else the one used last (`heard` in `main.js`).
  Herdr tells no page which pane it's in, so it hears it from the strip over it, which `tc-pane` draws right before it (`stripOver` in `pages.js`), and alone in the shown tab it's in that one (`aloneShown`).
  An id in its props would be simpler, and would give each page a `localStorage` of its own, with none of your open docs in it.
  What's kept about a page is kept by its pane, never by its tab.
  What's still to answer in an open doc is a list under its tab, `shared/tab-asks.js`.
  Which doc the Docs tab is named after, whether it needs you, and which one it opens on are one rule, `shared/doc-tab.js`.
  Herdr's own name for that tab stays "Docs", so read `tabFace` for what the row shows.
  `no-handle.mjs` takes Herdr's drag handle off a page beside another pane, by writing to the document where Herdr keeps its tabs.
  Herdr looks there every half second and until then takes back what's done to a tab, so a program that writes there does it once things have settled (`dropHandles`).

## On every page

- **What shows while a page is first read is `shared/skeleton.js`**: the bars and blocks, the pulse, the fade down the rows, and `Wait`, which says when it
  comes and goes. The list of docs (`docs-skeleton.js`) and Home's parts out of the activity log (`home-skeleton.js`) use it, sized from what they showed last,
  which each keeps as sizes only, Home's for each of the last few sizes of its pane. The card at the sidebar's foot has them for each number of its own (`Wait.around`).
  A place that waits again and again, like Files' folder or the file that's open, takes `shared/waits.js`: `Waits`, looked at on each draw, and its `rowBars`, `codeBars` and
  `pageBars`. A new list, file or card that reads something starts there, never with "Loading…". Changes' list, the sidebar's Activity and the filters over Activity's
  page take the room they had last time, kept in `localStorage`, so the first draw after a start is as tall as what comes.
- **A list that scrolls gets `scrollBar` from `shared/scroll-bar.js`**, after it in a `relative()` box, and never Herdr's
  `overflow_y_scrollbar()`, whose square bar can't be changed. It stands in the 8px beside the rows, so nothing that lights up reaches further: where rows end closer, move the bar with `right`, or give a menu's rows `barRoom`. For sideways scrolling, leave `BAR_ROOM` below the rows and use `sideways: true`, or `sideThumb` where the view moves its own rows. The bar stays in sight as long as there's more to either side.
- **A scrolled page melts into its row** (`shared/page-edge.js`), with no line, and each page draws that edge and not itself as it leaves its top.
- **Register keys with `.map(panelKeys(t, handle))`** from `shared/motion.js`. Escape dismisses an open preview first, even while the keyboard is still in the page or a box under it.
- **A page that takes the keyboard passes on a paste**, with `pastes(e, cx)` from `shared/paste.js` first in its handler. Herdr pastes only into a terminal, so a dictation, which presses Ctrl+V, was lost once a page had been clicked. `tc-tabs` gives it to the chat last used in the tab, and the keyboard too. A text field takes its own before the page hears it. Never bind the key in `keys.json` outside `terminal`: that takes it from the field in `tc-search`.
- **Which project a thing is from comes from `shared/projects.js`**, and a row says it only through `inProject`, as "in billing",
  so nothing shows while one project is on the go. A list leaves out the project most of its rows share (`usualIn`), and resting on such a row says it (`leftOut`).
  A new list goes through `here`, or the switch over the pages would miss it, and one of what needs you adds `elsewhere`, the line that counts the rest and brings it back.
  Whether one thing is in what's shown is `isHere`, which takes a lane as well as a project. What has no project says "in Everyday" (`placeOf`) where it's mixed with others. An entry of
  the log goes by `projectIn`, since only a push or a ship has its repo, and a request by `askIn`: the project it says (`activity ask --project`), else its session's, else where its links go.
- **A project is in a lane, by the lists in `shared/lanes.js`**, the one place to change them. This repo names no work project there. A computer's own list is `~/.local/state/activity/lanes.json`, which
  `activity lane <project> <lane>` writes, and it wins. What has no project is Everyday. A guess is worked out as the log is read, and only one that was put right, or that's over, is written down.
  The switch lists the lanes with something in them (`lanes`), each with its projects under it. `mods/tc-side/projects.js` works out what's on the go once and tells the rest: a session's folder, today's
  log and every open request count, so nothing that needs you is in a lane the switch leaves out.
- **The dot on a part that changed** comes from `activity ask <number> live "…" --on <part>` only where I can see or try something new. A new heading takes `onHeading` from `shared/changed.js` and a line in `shared/changed-parts.js`. The dot goes over the top right of the icon, or over the gap after a name on Home, never in the row as another item. `shared/news-dot.js` draws it and the plain dot beside a time. The corner opens the change and the middle of the icon keeps its own press. Up to three parts have blue dots for an hour of active use, at most two days after the change. Resting opens the card with the live notes, newest first, and Activity. A press keeps it open, marks it read and loads any saved close-ups. The note captions the enlarged picture. Escape or a press outside closes the pinned card. Its hollow dot stays for two minutes after closing. A dot waits for the pointer to leave before disappearing, and the heading keeps its place.
