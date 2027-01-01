# Motion

What may move, what a mark that turns costs, and how something opens, slides or lights up. A page of [Herdr's guide](../../docs/herdr-ui.md).

## What Herdr can move

- Herdr can animate opacity, width, height, left and top, and a `.hover()` style never fades, and neither does `lit` or `lights` from `shared/motion.js`, which nearly every highlight is: Herdr lays out the whole panel at each step of a fade (their issue #1759), up to ten times for each row the pointer passes. Herdr lights those by itself, so what only lights up costs no draw of ours. A row's highlight reaches 8 past its words at both sides, `mx(-8).px(8)`, with a row's corners, so the words stay in line with what's around them; `test/lit-rows.mjs` fails for a row whose highlight touches them. `Motion.has(id)` in a draw has the view drawn again whenever the pointer comes to that or leaves it, so ask it only where something else changes too. The sidebar's "See all" uses `shy`: it shows while the pointer is on its heading and keeps its room. On Home the heading itself opens its page. A button that does something with the row you're on, like dismissing it or pinning it, is `trade` from `shared/row-end.js`: it comes in the place of a quiet fact at the row's end, has a stop for the keyboard, and needs a row in the right-click menu too, for a touch screen. What waits on me or failed stays in sight. A row that's selected lights up with `picked(t)`, so pointed at, selected, both, and pressed are four fills. Give everything that moves its own `.id()`, since Herdr otherwise tells parts apart by place and a removed row hands its motion to the next. A row inside `v_virtual_list` takes no handlers: one makes the whole list draw blank with no error, so those rows keep `.hover()`. Keyboard picks, row selection, tab switches and diff lines stay instant. What opens in place does it through `Motion`: `fold` on the press, `folded` around its rows (`spread` in a list that scrolls to a row, since Herdr scrolls only to a list's own children), and `foldArrow` for its arrow, which is there open and closed. The room opens first and the rows fade in once all of it is there, and shutting goes the other way, so no words are ever sliced by the edge. Herdr can't turn or scale a drawing, so that arrow is a row of drawings a few degrees apart, each shown at its moment by a delay the fold's easing gives; `gapArrow` for hidden lines and `folderIcon` do the same, and `swap` fades between any other two icons. Two icons that share an outline look pale halfway through a fade, so those get drawings too. Each needs the view's `Motion` as `t.motion`, and is one drawing while it holds still. What sits under it has to be in the same view to move with it: a `layout.resize` can't move smoothly, and each one draws every panel again, so the sidebar's three lists are one block that `tc-side` divides itself.
  - **The sidebar's fold has no motion on purpose** (tried 2026-12-24). Its new width lays out the page beside it again, which takes the
    frames the motion needs, so two dim ones were all that showed.
  - **A window that isn't in front moves things at about 30 frames a second**, a private one included, so judge a motion there by how long a
    frame takes and not by how many there are.

## What goes on by itself

  - **A mark that turns is cheap in one place only**, about 3ms a step (seven agents at work, 2026-12-22): in the mod's own view, with no `Popup` (a closed one counts),
    `Popover`, `Menu`, `scrollBar` or `.hover()` that changes opacity anywhere in that view. With one of those, or in a view inside
    another, Herdr lays out the whole mod at each step, eight times a second for as long as an agent works: 21ms for the sidebar, 27ms
    for Files. So put the other thing in a view of its own with `RowViews.part` (a `scrollBar` with `drags: false`, and its `dragBar` in the list's own view, or no drag moves the list), and draw a row's mark over it from the list, with
    `row`'s `over`, as the sidebar does with the ring of a session at work and the one of its step. Home's sections leave the place of theirs empty and the page
    draws them over (`tc-docs/home-rings.js`): seven there cost no more than none (12/25), and a card or tooltip still covers them. Where neither fits,
    the mark is a circle half full, since a ring that stands still looks stuck, and one in a view within another is that by itself (`canTurn` in shared/work-states.js). A card
    that opened on a row is the exception (`opened` there): it's up only while you point at it, so its rings turn and Herdr lays out the panel meanwhile. A test of a panel that's on screen all day has
    `dear` in `herdr-app/test/turning.mjs` say that none of its marks costs that: Home's did on 12/24, for a quarter of a core.
    Every mark turns by one clock, so where a turn starts can't be said, nor can it be held: what has to stop and go on needs a clock of its own,
    like the hills' (`tc-side/hills-moves.js`).
  - **`spin` is the only motion that never stops and is cheap** (Herdr 0.1.21). Any `loop`, opacity too, draws its whole panel 30 times a second, and `frames`
    at each of its steps: a working ring that also faded took the window from a tenth of one core to over a third. `gpui-kit.d.ts` says `spin` runs at 30 a second
    too, and it's ten. Herdr's main branch had made `spin` in any view and an opacity `loop` on a plain icon or an empty filled box cheap by 12/21, and no other loop, so look again after an update: a soft ping
    round the ring of a step (tried 12/25, over twice the work of a ring that turns) could then be cheap. Judge motion by a recording at real size, never by frames.
- **To have something small change brightness for as long as it likes, turn a wheel behind a slot**: an svg whose strength goes up and down around it, seen through a box a few px tall, never looks like it turns, and `spin` is the only motion
  drawn without the panel around it. That holds in a panel's own view alone, where Herdr paints it over everything else that view has, so put a slot only where nothing lies over it
  (cards and menus still cover it). With something on the wheel's rim, it drifts through a wide slot, like the hills' clouds (`tc-side/hills-alive.js`). A wheel with sectors cut out of it has a slot of one color come and go at set steps, which is how the animals in the agents list and on Home work (`shared/animal-loop.js`, and `home-rings.js` lays them over Home's parts). The Inbox's embers glowed that way on 12/24 (`git log -- herdr-app/mods/tc-side/embers.js`).

## What slides or arrives

  - **What slides starts after the draw its press brings, and other writes wait for it**: `hush(ms)` as it starts and `hushed()` in
    whatever would write or draw meanwhile (`shared/quiet.js`), or a 200ms slide spends itself in two long frames.
  - **What a press brings in moves with the draw the press makes.** Herdr moves only what it drew before, so drawing something a step away and
    then again where it goes costs two whole draws before anything shows: 50 to 110ms on a long doc, which felt like lag. `arriving` in
    `shared/motion.js` keeps empty boxes standing where a page comes from, and the page goes in one. A shared write, which draws every
    panel, waits until the page is in (`comingIn` in tc-docs).
  - **Where a press puts one thing in another's place, the two trade in one place that moves once**: `eases` on the press, `eased` around the
    place and `trades` on each of the two (`shared/motion.js`). The room goes straight from the height it had to the one it gets, with no
    spring, since whatever is under it moves too. Taking one out before the other opens is what made Reply in a doc go 17px up and
    then 40 down (2026-12-26). The easing goes inside whatever has a fill, or its edge gets there before the words do.
  - **A number that changes where it stands rolls**, with `rolling` from `shared/rolling.js`: how many HQ shipped, and the counts under Today on Home
    (Tommy, 12/31: "I kind of like having nice animation movements here and there"). Each digit counts on down a column of its own, so one draw starts it and another number
    halfway turns it around. It's for a count that changes a few times an hour, never a clock, a percent or tokens that tick, and for three numbers
    at most that change together. One change took about 85ms of processor time more for both places together, spread over its 260ms, and none at rest (1/1).
  - **An element Herdr already knows takes a new place one frame late**, with a policy of 1ms too. So a list drawn in its new order, each
    row set back to where it was, flashes the new order for a frame. Give what moves a new id for each trip, as `Slides` in
    `shared/slides.js` does, which slides rows between groups. A spring's bounce is a share of its trip: 1.5% is a pixel on a switch and
    5px on a row, so rows get none. The timings, one for each kind of motion, are at the top of `shared/motion.js`.
