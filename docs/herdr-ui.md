# Changing Herdr's UI: start here

Verdict: nothing for you; a session reads this before it changes anything you see in Herdr.

Read this page, then only the one part of the guide its map names. Bare paths here start at `herdr-app/mods/`, `shared/` is `herdr-app/shared/`, and the guide's parts are in `herdr-app/guide/`.

## A small change

One spot's size, spacing, color, icon, place or words, on a screen that's there, with no change to what it does.

1. **Find it.** Search for its words: `grep -rnF "the words" herdr-app/mods herdr-app/shared --include='*.js'`. Words with a number in them are put together in code, so search for the part that never changes. With only a screenshot, use the map below. The first line of each file says what it draws.
2. **Look for an earlier pick it would turn back:** `grep -n -i "<the thing>" docs/design-picks.md docs/decisions.md`. If there is one, say so and do what Tommy asks now, since the newer word wins, and change that entry in the same commit.
3. **Read the part of the guide with its rules,** by its heading: `sed -n "/^## Tooltips/,/^## /p" herdr-app/guide/cards.md`. A new color or icon has its rules in `look.md` too, and a change in `herdr-app/themes` reads `docs/decisions.md` as well. A change of words needs only what the map names for that spot.
4. **Change it, and its test with it.** Every other place that says the same thing changes too, so search for the old words once more, tests included. Words alone get no new test. `node --test herdr-app/mods/tc-docs/board.test.mjs` runs the one beside a file, and where it has none of its own, `grep -rl "<file name>" herdr-app --include='*.mjs'` finds who tests it. Home's cases are in `herdr-app/test/home-page.mjs`, run by the three `home-page*.test.mjs` files.
5. **Check it.** Run `.github/bun.sh fmt`, commit, then run `.github/linux-tests.sh changed`: the type check, the linter and every test the change can reach. Its last line says whether all passed, and the type check and the linter say something only when they fail. Then amend the commit's `Checked:` line with how it ended, and with any `presses: SKIPPED` line it printed. Where it can't use GitHub, do what `CLAUDE.md`, "CI" says. In a cloud session the unreadable-file cases in `bin/docs-backup*.test.mjs` can fail as root on main too.
6. **Put it live and look once.** On Tommy's computer: push, run `./install.sh` in the main checkout, then `herdr-app status` for errors and `herdr-app shot <file>` of the window as it stands. Never click, type, scroll or move the focus there. In a cloud session, take one picture of the made-up window instead: `herdr-app/cloud.sh node herdr-app/win.mjs --demo "do tc-docs.page=home" "shot home.png" close`. What isn't in the picture, like a tooltip, goes in the close as not seen, and isn't chased.

That is all `ui-done.md` asks of a small fix, so neither it nor `ui.md` is read for one, and neither are `design-picks.md` and, but for a theme, `decisions.md` past what the search finds. It needs no plan, no Kitchen sink, no timing and no critic. The close has the picture and the new words, and `CLAUDE.md`, "The check", says whether it's reviewed before the push or after.

**Something added beside its like, a row, a number or a button,** goes by the same steps, with a few more:

- What it counts comes from where the page has that number already, so two places never disagree. A new part that can be pressed has a line in `shared/part-names.js`.
- It gets a test that fails without it: `.claude/references/testing.md`.
- Before it's live, look at it in the made-up window, dark and light, with nothing in it and with a lot, and press it. The steps are at the top of `herdr-app/win.mjs`. The made-up day starts with nothing decided, shipped or committed. In a cloud session, with that window open, `node herdr-app/photos-demo.mjs parts ~/.local/state/herdr-windows/bed-1/demo` puts some in it, and `heavy` a lot. Commits stay at none, since the made-up repos have no `user.email`: set one with `git config` in the repo under `bed-1/demo/Developer`, commit there, and wait three minutes, which is how often Home counts them.
- Then do the checks and the critic of `.claude/references/ui-done.md`, with `trying.md`, "Before a Herdr screen is done".

**Anything changed in the sidebar is looked at folded too**, with the list each cell opens and a row's card beside it: `do layout.resize --id sidebar --px 48`, then `move` over the cells.

## A bigger change

A new part, page or layout, a part many screens share, anything that moves, or anything that saves, sends, deletes or takes typing.

1. Read `.claude/references/ui.md` and the parts it names for what you touch. Then read `docs/design-picks.md`, "What I'm going for", with the picks a search finds there, and each part of the guide the map names for what it touches. What follows the pointer, a scroll or typing needs `speed.md` too, what moves `motion.md`, and what takes words `answers.md`.
2. Build it in a private window, never in Tommy's: `trying.md`, "Where to look at a change". Use what `herdr-app/shared/` has, and draw a new part in the Kitchen sink.
3. Take `herdr-app/photos.sh before <screen>` and `after <screen>`, then do the checks and the critic of `ui-done.md`, with `trying.md`, "Before a Herdr screen is done".
4. Run `node herdr-app/stress.mjs` once at the end, beside the review and the tests. It has to be no slower than main.
5. Put it live as above, and say in the close how to undo it.

## A new rule of taste

When Tommy says how something should look or feel from now on, or picks between drawings, write it down in the same change: a pick, with what lost and Tommy's words, in `docs/design-picks.md`; a choice about themes, tools or how it's built in `docs/decisions.md`; and a rule for one part of the screen in that part of the guide. Change the line that's there before adding one. A new page of the guide goes in `docs/mods.md` and in the map.

## The map

| What Tommy calls it | What draws it | Its rules |
| --- | --- | --- |
| The page buttons, search and fold at the top left | `tc-side/top.js`, `shared/page-buttons.js` | `pages.md`, "The five pages" |
| The Inbox, a question, its choices | `tc-side/inbox.js`, `shared/inbox-cards.js` | `answers.md`, "What needs you" |
| The box for your own words, Send, Undo | `shared/own-words.js`, `shared/deliver.js` | `answers.md`, "Boxes and Undo" |
| The agents list, a row in it | `tc-side/agents.js` | `agents.md`, "Its steps and state" |
| The dots or ring that say how far an agent is | `shared/steps-view.js` | `agents.md`, "Its steps and state" |
| An agent's name, icon or animal, the move it does | `shared/session-line.js`, `shared/agent-animals.js`, `shared/animals.js`, `shared/animal-moves.js` | `agents.md`, "Its name, icon and animal" |
| HQ's row, how many shipped today beside a rocket | `tc-side/agents.js`, `tc-side/shipped-card.js` | `home.md`, "Facts Home shares" |
| Cloud, To review, Your PRs, Unpushed, Activity in the sidebar | `tc-side/sections.js`, `tc-side/cloud.js`, `tc-side/reviews.js` | `sidebar.md`, "To review, Your PRs and the cloud" |
| Spaces | `tc-side/spaces.js` | `sidebar.md`, "Sections and their room" |
| The hills | `tc-side/hills-scene.js`, `tc-side/hills-strip.js`, `tc-side/hills-bay.js` | `hills.md` |
| The rings at the bottom, the usage card | `tc-side/usage-foot.js`, `tc-side/meters.js` | `sidebar.md`, "The rings and the card at its foot" |
| The made-up Herdr, the strip at its foot, its page of parts | `herdr-app/parts/tc-mock/`, `herdr-app/parts/tc-live/` | `trying.md`, "Where to look at a change" |
| The folded sidebar | `tc-side/rail.js`, `shared/folded.js`, `shared/askers.js` | `sidebar.md`, "Folded" |
| Home's headline, the cards that need you | `tc-docs/home-needs.js` | `home.md`, "What's on them" |
| Today on Home, the day by its hours and its numbers | `tc-docs/home-today.js`, `tc-docs/home-day.js` | `home.md`, "What's on them" |
| Your requests, Finished, the list and the board | `tc-docs/home-asked.js`, `tc-docs/asked-one.js`, `tc-docs/asked-landed.js`, `tc-docs/board-view.js` | `home.md`, "What's on them"; `board.md` |
| Went wrong, To review, Where things stand and the commit squares on Home | `tc-docs/home-wrong.js`, `tc-docs/home-reviews.js`, `tc-docs/home-repos.js`, `tc-docs/home-side.js` | `home.md`, "What's on them" |
| The agents on Home, the Agents page's table, other work under both | `tc-docs/home-agents.js`, `tc-docs/home-crew.js`, `tc-docs/home-table.js`, `tc-docs/home-loose.js` | `home.md`, "What's on them" |
| Which section is on Home, and its sizes | `SECTIONS` in `tc-docs/home-page.js`, `tc-docs/home-style.js` | `home.md`, "What's on them" |
| The row over a page, the open docs | `shared/page-bar.js`, `tc-docs/tidy-tabs.js` | `pages.md`, "The five pages"; `docs.md`, "The reader and its list" |
| A doc, its comments, its pictures | `tc-docs/docs.js`, `shared/page.js`, `tc-docs/comments.js` | `docs.md` |
| Today, the front page | `tc-docs/today-front.js`, its chart in `tc-docs/day-chart.js`, the hours in `shared/day-hours.js`, its cards in `shared/recap.js`, its facts in `shared/day-told.js`, what comes next in `shared/schedule.js`, and its order and sizes in `shared/plan-order.js` | `docs.md`, "The doc called Today" |
| Activity: a day, the week, the month | `tc-docs/activity-page.js`, `tc-docs/activity-calendar.js` | `activity.md`, "The day, the week and the month" |
| A recap of any days: its menu and its page | `tc-docs/activity-recap.js`, `tc-docs/range-front.js`, its words in `shared/range-told.js` and `shared/range-text.js` | `activity.md`, "The day, the week and the month" |
| An entry of Activity, the headline on it | `shared/gist-view.js`, `shared/gist.js` | `activity.md`, "An entry" |
| Analytics, a chart | `tc-docs/analytics-page.js`, `shared/charts.js` | `activity.md`, "Analytics" |
| Changes, Files, code | `tc-changes/reader-view.js`, `tc-files/code-view.js` | `changes.md` |
| The report on a pull request | `tc-changes/report-view.js`, `tc-changes/report-map.js` | `changes.md`, "The report on a pull request" |
| The tabs along the top, the ⋯ and + there | `tc-tabs/main.js`, `shared/tab.js` | `tabs.md`, "The row of tabs" |
| The button that takes a still to comment on | `shared/stills.js`, `tc-tabs/still.mjs` | `tabs.md`, "A still of the window to comment on" |
| The row over a terminal, its × | `tc-pane/main.js`, `shared/close-check.js` | `tabs.md`, "Closing and renaming" |
| A notice, the search | `tc-tabs/strip-notice.js`, `tc-search/main.js` | `tabs.md`, "Notices and search" |
| A tooltip | `tipOn` in `shared/tip.js`, beside the control | `cards.md`, "Tooltips" |
| The card that opens when you point at something | `shared/hover-card.js`, `shared/agent-card.js` | `cards.md`, "Hover cards" |
| A right-click menu, the box that asks first | `tc-menu/items.js`, `shared/menu.js`, `tc-ask/main.js` | `cards.md`, "Menus and dialogs" |
| A link | `shared/outward.js`, `shared/link-says.js` | `cards.md`, "Links" |
| Colors, themes, corners, shadows, text sizes | `shared/look.js`, `herdr-app/themes/` | `look.md` |
| An icon | `herdr-app/icons.mjs` | `look.md`, "Icons" |
| A button, a list's row, a text box | `shared/buttons.js`, `shared/row.js`, `shared/field.js` | `look.md`, "One set of parts" |
| The light, the gaps, the frame, an edge you drag | `shared/window-light.js`, `shared/frame.js`, `shared/edges.js` | `window.md` |
| Something that moves, fades or folds | `shared/motion.js` | `motion.md` |
| Bars while something loads, a scroll bar | `shared/skeleton.js`, `shared/scroll-bar.js` | `pages.md`, "On every page" |
| The cursor while something is dragged | `shared/drag-cursor.js` | `window.md`, "The frame" |

No screen of its own: what a draw may cost is in `speed.md`, memory and installs in `installs.md`, the type check, where programs run and what ends the whole window in `code.md`, Herdr with no screen in `cloud-session.md`, and what a copy of this repo changes for itself in `customizing.md`.
