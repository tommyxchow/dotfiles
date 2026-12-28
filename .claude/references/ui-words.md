# Words, numbers, lists, and charts

Read this before writing words on a screen, showing a number or a time, or building a list, a table, or a chart. `ui.md` has the core.

## Words

- Write UI copy in natural words, the way Apple's interface guidelines do ("What's the reason?" over "Report"), in sentence case for sentence-like phrases and Title Case for short labels and product names. Facts that belong together read as a phrase, like `Working for 23 minutes` over `Working, 23 minutes`, while labels, counts, and columns stay short. A button is one short word where its target is plain, like `Send`, and names the target only where it could be another. A name someone typed keeps its own case. A field, a section, or a thing the user tracks, like a session or a doc, keeps one name on every screen and in chat, and a row shows the name the user would look for it by. Copy leaves out dev terms and instructions the UI already implies, like "click to open". Text that only repeats what the screen shows usually goes too, like a description under every heading.
- An action keeps one verb in its button, tooltip, menu item, and the message after it, like Mark as done and Marked as done. A status says what it means for the user, like `Nothing needs you` over `Good`. A try that failed reads `Couldn't …`, and something that can't work here reads `Can't …`. Before writing a string, search how the app already says it, and when one is reworded, change every place that says it.
- A section heading in a sidebar is one word when that word is plain, like Inbox or Agents, and two, or three at most, when one leaves out whose or what it is, like Your PRs. Its tooltip adds detail, never the meaning.
- A value that already says what it is, like a branch name, a file size, or `3:40pm`, needs no label, and a count carries its own, like `4 unread` rather than `Unread: 4`. Where people look things up by the label, like a settings or specs page, the label leads and the value is the quieter one.
- Cut long text where the part that tells it from its neighbors survives: at the end for titles and prose, at the start for the current folder of a deep path, in the middle for a file name, a URL, a hash, or a branch with a shared prefix. Test it on rows like `button.test.tsx` beside `button.stories.tsx`: once cut, they still read apart, and the whole value is always one hover, click, tap, or keypress away. Wrap a list people scan, like menu options, instead of cutting it.

## Numbers, times, and dates

One format per kind of value, the same on every screen, and each is formatted in one place, not inline.

- A number that changes in place, like a count, a timer, or a price, is set in tabular figures (`tabular-nums` in Tailwind, `FontFeature.tabularFigures()` in Flutter), which only works when the font has them, so check that it does. When the app can't turn that feature on, ship a copy of the font with those digits as its plain ones. Digits stacked in a column are tabular too; a number inside a sentence stays proportional.
- A clock time is 12-hour and lowercase with its minutes and no space, like 3:40pm. A date is `Dec 19` in a list and `December 19` in a sentence or title, with the year only outside the current one, no ordinals, and ISO only for machines.
- When something happened steps down with age: the time today, `Yesterday`, the weekday for two to six days back, then the date. With room the time follows the day, and a narrow slot drops it first. How long something has been going is a duration instead.
- A duration is `1h 48m` where space is tight, at most two units, the smaller one first to go, and spelled out in a sentence or tooltip, like "3 minutes". `1:05:09` is only for a timer or a media length.
- A count says its unit once: `1 file` or `12 files` alone or in a sentence, and a bare number once three or more sibling rows would repeat a unit the heading, icon, or screen already names. Keep the unit when neighbors count different things. Position in a set is `3 of 12`.
- Thousands take a comma from four digits, except years, ids, ports, and gutter line numbers. Tight space takes `1.2K`, `12K`, `1.2M`. A percent is whole and unspaced, `82%`, and a percent used rounds down. A size is `1.2 MB`.
- A removed or negative number takes the real minus sign, `−40`, beside `+1,204`. A range takes an en dash in a label, `Lines 41–43`, and "to" in a sentence or wherever a value can be negative.
- The mono font is for what gets copied, typed, or compared character by character: branches, hashes (seven characters), commands, the path over a file's code, ids, ports, versions, and line numbers beside code. It reads larger, so beside other words it's a pixel smaller. Lists of files, titles, sentences, buttons, and quantities stay in the UI font.
- A value shortens by stepping down a format, never with an ellipsis. A moment's full form, like `Saturday, December 19, 2026 at 3:40pm`, shows on hover, and a hover card that lists it with other facts says `today at 3:40pm`.

## Lists and tables

- List rows fit their content. Fix heights only in grids or where frequent changes would make rows jump.
- When rows repeat the same connecting words, like `Picked a over b`, show the structure with position, weight and marks, and keep words for what differs. A question comes before its answer, as it's said, with the question quiet and the answer the one the eye lands on. A name most rows share, like their project, goes only on the rows that differ, with the full version on hover.
- Who did a thing sits at the left with its words, first on the quiet line under the title, never in a column of its own between the title and the time.
- A heading stays in view while its content scrolls when it's still needed to read or act on what's under it, like a table's columns, a list's group, or a card's question: small, with a soft fade under it. Leave it out where it would eat a short window or a phone's screen, or on a page read straight through.
- Values a user compares sit in aligned rows or one column, not in separate cards.
- A number column's header lines up with its cells, right-aligned for both, and a column keeps one unit and one precision, with no decimals the data doesn't support. Text columns and their headers stay left-aligned.
- Pressing a filter or a part of a chart updates everything on the page it's about, itself included, so what's chosen always shows.

## Charts and counts

- A number shows its unit, its period, and what it's out of, near where it's read, like `82% of 1,204 runs this week`. Two counts with different totals are compared as rates, or the totals are shown. A chart, table, or mock never gets an invented metric, label, or date to fill space.
- Bars and columns usually start at zero, since a cropped axis makes a small gap look big; a view of a range or a change is fine when it's labeled as one. A set of bars is laid out as one thing: labels, plot, and values each share a column, so every bar starts on the same line and only its length differs. Small charts shown side by side share one scale unless the screen says they don't.
- Label a line or bar directly where there's room, and keep a legend for when there isn't. A note or marker sits on the mark it explains, and a label never has a line or bar running through it.
