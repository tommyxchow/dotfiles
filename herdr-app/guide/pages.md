# The pages, and what they all have

How Home, Agents, Docs, Activity and Analytics open and move, and loading, scrolling, pasting and projects on any of them. A page of [Herdr's guide](../../docs/herdr-ui.md).

## The five pages

- **`tc-docs` is ours from scratch, so nothing in Herdr replaces it.** It is Home,
  Agents, Docs, Activity and Analytics, each up at most once in a tab, on any side of a session or of each other, and one alone changes in place.
  `shared/pages.js` lists the five and knows which one each pane shows, `page-buttons.js` draws the five buttons that open them (`nav-button.js` is the button, for Files and Changes too), in the sidebar's top row
  or, folded or very narrow, under it, and `docs-open.js` opens a page or a doc from
  anywhere, moves it, and closes it. The one row over a page is `shared/page-bar.js`: the page says what's in it (`bar()`),
  `tc-pane` draws it in the header Herdr puts over each pane of a split, the page itself where it's alone in its tab (`PageRow`), and its buttons send that page `tc-docs.to=<pane> press=<command>`.
  Every page on screen hears a command, so one without `to=` goes to the page that can do it, or else the one used last (`heard` in `main.js`).
  Herdr tells no page which pane it's in, so it hears it from the strip over it, which `tc-pane` draws right before it (`stripOver` in `pages.js`), and alone in the shown tab it's in that one (`aloneShown`).
  An id in its props would be simpler, and would give each page a `localStorage` of its own, with none of your open docs in it.
  What's kept about a page is kept by its pane, never by its tab.
  What's still to answer in an open doc is a list under its tab, `shared/tab-asks.js`.
  Which doc the Docs tab is named after, whether it needs you, and which one it opens on are one rule, `shared/doc-tab.js`.
  Herdr's own name for that tab stays "Docs", so read `tabFace` for what the row shows.
  `no-handle.mjs` takes Herdr's drag handle off a page beside another pane, by writing to the document where Herdr keeps its tabs.

## On every page

- **What shows while a page is first read is `shared/skeleton.js`**: the bars and blocks, the pulse, the fade down the rows, and `Wait`, which says when it
  comes and goes. The list of docs (`docs-skeleton.js`) and Home's parts out of the activity log (`home-skeleton.js`) use it, sized from what they showed last,
  which each keeps as sizes only, Home's for each of the last few sizes of its pane. The card at the sidebar's foot has them for each number of its own (`Wait.around`).
  A place that waits again and again, like Files' folder or the file that's open, takes `shared/waits.js`: `Waits`, looked at on each draw, and its `rowBars`, `codeBars` and
  `pageBars`. A new list, file or card that reads something starts there, never with "Loading…". Changes' list, the sidebar's Activity and the filters over Activity's
  page take the room they had last time, kept in `localStorage`, so the first draw after a start is as tall as what comes.
- **A list that scrolls gets `scrollBar` from `shared/scroll-bar.js`**, after it in a `relative()` box, and never Herdr's
  `overflow_y_scrollbar()`, whose square bar can't be changed. It stands in the 8px beside the rows, so nothing that lights up reaches further: where rows end closer, move the bar with `right`, or give a menu's rows `barRoom`. A doc's outline, its "On this page" menu and Changes' list of pending
  comments have none.
- **A scrolled page melts into its row** (`shared/page-edge.js`), with no line, and each page draws that edge and not itself as it leaves its top.
- **A page that takes the keyboard passes on a paste**, with `pastes(e, cx)` from `shared/paste.js` first in its `on_key_down`. Herdr pastes only into a terminal, so a dictation, which presses Ctrl+V, was lost once a page had been clicked. `tc-tabs` gives it to the chat last used in the tab, and the keyboard too. A text field takes its own before the page hears it. Never bind the key in `keys.json` outside `terminal`: that takes it from the field in `tc-search`.
- **Which project a thing is from comes from `shared/projects.js`**, and a row says it only through `inProject`, as "in billing",
  so nothing shows while one project is on the go. A list leaves out the project most of its rows share (`usualIn`), and resting on such a row says it (`leftOut`).
  A new list of the pages' own goes through `ours`, or the switch over the pages would miss it, with what has none in `unplaced`, behind one line at its end.
  What needs you goes through `here`, as the Inbox does, which lets that through and says "no project" (`placeOf`), with `elsewhere` for the line that counts the rest and brings it back. An entry of
  the log goes by `projectIn`, since only a push or a ship has its repo.
- **The dot on a part that changed** comes from `activity ask <number> live "…" --on <part>`. `shared/changed-parts.js` lists the parts that can have
  one and picks which do, the sidebar shares them, and `shared/changed.js` draws the dot. Resting on it says what changed, and a press opens its
  picture, or else its entry in Activity, and takes the dot off. After 7 days it goes by itself. A new heading takes `changedDot` and a line in
  that list, and a test fails when a part in the list is no longer drawn.
