# Loading, saving, errors, and speed

Read this before building what loads, saves, sends, fails, is empty or still filling up, updates by itself, or feels slow. `ui.md` has the core.

## Before the content is there

- Until its real content arrives, a screen never shows the wrong view, an empty state, or a blank popup, and a chip, toggle, banner, or access, owner, or action control whose meaning depends on the answer stays dimmed or hidden, so a default never reads as on, connected, or open.
- A pending indicator waits about 400ms so fast loads show nothing, then stays about 300ms or more so it never flashes, and past about ten seconds it shows real progress and a way to stop: a count like `3 of 12 files` or the step it's on, never a made-up percent. Once a wait is long enough to show, it takes the shape of what's coming. Anything that loads or can take long gets a skeleton, a narrow panel, a card and a picture's box included, and a decoration gets none. A pressed button gets a spinner inside it and keeps its width. What's already on screen stays up while it refreshes, and a skeleton never replaces it.
- **A skeleton is the loaded page with bars for its words.** One component draws both where it can, sized from the last visit or a sample, so they can't drift apart. Each line of text keeps its full height and gets a bar as tall as its capitals, each button gets a block its own size, and an image gets its blurred copy where it has one, as below, or else a block. What's already known, like a heading, is real from the start, only what's sure to come is drawn, and a list's rows fade out down the page. Check it with a picture of the skeleton laid over the loaded page: every bar sits on its text, every box on its box, and nothing moves.
- A skeleton moves as one, in a single pulse of about 2.4 seconds or a sweep of about 4, and holds still with reduced motion. Its region changes once, in one crossfade of about 200ms, never piece by piece, and a load that fails ends in an error with Retry. On the web, Skullet can build one from the page's own markup.
- An image that scales with the layout says how wide it renders with `sizes`, since without it the browser fetches a file several times too big. Images in the first screenful load eagerly, the largest at high priority, and the rest stay lazy. One that takes time to load holds its exact size from the start, shows a tiny blurred copy of itself (a ThumbHash, or Next's blur placeholder, which it makes only for a static import), and fades to the sharp one in about 200ms, or swaps at once when it's cached or under reduced motion.

## When it's empty or still filling up

- An empty view hides counts of nothing, dims controls with nothing to act on and keeps the ones that lead out. Never had anything: what goes here and how it gets here. Nothing matches: what was searched or filtered, and a button that clears it. Couldn't load: what failed, and Try again. Work done, like an empty inbox: say so, no button. A blank field stays blank, with no warning color or icon. Hide empty sub-sections, except what waits on the user: it keeps its place near the top, above any list that can grow, with one line when nothing waits.
- **A page that is still filling up says so.** It names what it has so far, what is still to come and what brings it, and when it last changed, in one quiet line at its top, and gives something useful meanwhile. It never passes for finished, and never looks like loading when nothing is on its way.
- Empty, loading and error messages keep the content's insets and row height.

## Saving, sending, and errors

- Seed form defaults or a save payload only once their query has succeeded, never from `data ?? []`, since a pending query isn't "none" and a form seeded from it and saved wipes real data.
- Only the save that owns a lock releases it (a generation token), and a stale async restore can't overwrite a newer URL or hash.
- A toggle flips at once and flips back with a text error if its save fails. Any error sits beside what failed, says in plain words what went wrong and what to do next, and keeps what the user typed, like `Couldn't send to HQ. Your answers are still here, so try again.` Say it failed only when that's known. When no answer came back, say that, like `No answer from HQ yet. It may still arrive.`, so nobody sends twice.
- A form stays quiet until it's sent. Then every wrong field says under it what to fix, and the keyboard lands on the first one. From then on, a field's message goes the moment it's right. Send stays pressable once anything is filled in, so pressing it says what's missing. A field is checked earlier only for what nobody can know until they try, like a taken name, and only after they leave it.
- **A lost connection mends itself, and typing never waits.** Retries back off, with some randomness and a longest wait, and never repeat by themselves what could happen twice, like a send. Heavy work behind a field, like a search, is debounced, while each letter shows at once and Enter runs it right away. A save that waited sends the newest words, never the ones it started with, and what's typed is kept if the page closes first.
- A result shows where the action happened: the button says `Copied`, the row changes, the new item appears. A toast is only for a result that lands out of sight, like a send that finishes after you left the page. It holds at most one button, waits while the pointer or keyboard is on it, and goes after about five seconds. One with a button, or an error, stays until it's dismissed.

## What changes by itself

- **A state the app can know is never marked by hand**: it reads the fact itself and changes the moment that does, and what only a person can know, like "I tried it on my phone", stays theirs to mark. A status, like passed, done, or all clear, shows only what was last checked. While a check still runs or can't be read, the screen says that and keeps what it last knew, never the finished or all-clear look.
- A list that updates by itself holds still under a hand: while the pointer or a finger is on it, a new or re-sorted row waits, or comes in where it moves none of the rows in view, so a press never lands on the wrong one.
- A step an agent took is one line: an icon, then a short sentence saying what it did, like `Edited trace.tsx`. Its state is in the words too, like `Running the tests` or `Couldn't run the tests`, never only in color or motion. A finished run folds to one line with how long it took, and opens to its steps. One that failed or is still going stays open.

## Speed

- Time performance inside the running app at my real screen size and with worst-case data, and change only what measures slow, with before and after numbers: the median of at least five runs per side, alternating old and new, with the range beside it. My desktop hides cost, so smooth here proves nothing for a laptop or a phone: go by the numbers or a slowed-down CPU. The budgets are one frame (16ms at 60Hz) per render while scrolling, typing, dragging, or resizing, and about 50ms for a one-off step like opening a long list.
