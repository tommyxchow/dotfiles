// The scroll bar of every list of ours. Herdr's own has square ends and no setting for them, and a mod can't scroll to an
// exact place, which a drag needs. So Herdr's stays, unseen, and takes the drags and presses, with ours drawn over it.
import { Background, div } from "gpui-kit";
import { Scrollbar, ScrollHandle, v_virtual_list } from "gpui-base";
import { checking } from "herdr";
import { dragCursor } from "./drag-cursor.js";
import { LIT, Motion, NEXT, UNLIT } from "./motion.js";
import { at as part, box, solid } from "./shapes.js";
import { cut } from "./page-edge.js";

// At rest it stands in the 8px beside a list's rows, clear of what lights up there, and with the pointer on it it's wider.
const REST = { wide: 4, right: 2 },
  HELD = { wide: 6, right: 1 };
// Herdr's, measured in the app: 6px wide, this far in and from the ends, and as short as it gets. `NUDGE` puts it under ours.
const IN = 4,
  LEAST = 48,
  NUDGE = IN - HELD.right,
  STRIP = 14;
// Herdr skips what has no opacity at all, presses too.
const UNSEEN = 0.001;

// How far from a list's top and bottom the bar's own room starts, for one that's to stand level with the first and the last thing in it: `over` and
// `under` are the room the list has before and after those.
export const levelWith = (over = 0, under = 0) => [over - IN, under - IN];
const both = (ends) => (Array.isArray(ends) ? ends : [ends, ends]);

// Herdr can still ask the virtual list for its last frame after the doc has closed.
function viewport(scroll) {
  try {
    return scroll.viewport_size();
  } catch (e) {
    if (!String(e).includes("scroll handle has been released")) throw e;
    return null;
  }
}

// Where the bar is, from the top of what it runs in, which is `ends` shorter than the list at both, or at each of two. Null for a list that fits.
export function thumbAt(scroll, ends = /** @type {number | number[]} */ (0), sideways = false) {
  const size = viewport(scroll);
  if (!size) return null;
  const length = sideways ? "width" : "height",
    room = size[length],
    all = scroll.content_size()[length],
    most = all - room;
  if (most < 1) return null;
  const [over, under] = both(ends),
    run = room - over - under,
    long = Math.min(run, Math.max(LEAST, (run * run) / (all - over - under)));
  return { top: (run - long) * Math.min(1, scroll.offset()[sideways ? "x" : "y"] / most) + IN, height: long - 2 * IN };
}

// A strip the view moves itself, like tabs or lines of code. The full eight pixels take a press.
export const BAR_ROOM = REST.wide + 2 * REST.right;

// A page can have any number of wide blocks, and Herdr only makes handles outside a draw.
// Its own bar takes the first frame, before the block has a measured size.
export function withBar(t, id, area, box, { sideways = false, scroll = null, table = null } = {}) {
  const own = t.motion;
  if (!scroll && own instanceof Motion && own.cx?.timer) {
    own.drawn.add(id);
    own.scrolls ??= new Map();
    if (!own.scrolls.has(id)) {
      own.scrolls.set(id, null);
      own.cx.timer.after(0, (cx) => {
        if (own.scrolls.get(id) !== null) return;
        own.scrolls.set(id, ScrollHandle.new());
        cx.notify();
      });
    }
    scroll = own.scrolls.get(id);
  }
  if (!scroll)
    return box
      .child(area)
      .child((sideways ? Scrollbar.horizontal(id) : Scrollbar.vertical(id)).mode("always").absolute().inset_0());
  return box.child(area.track_scroll(scroll)).children(scrollBar(t, id, scroll, { sideways, table }));
}
export function sideThumb(t, id, left, width, held, press) {
  const line = ({ wide, right }, color) =>
    div()
      .absolute()
      .left(0)
      .right(0)
      .bottom(right)
      .h(wide)
      .rounded(wide / 2)
      .bg(color);
  return div()
    .id(id)
    .absolute()
    .bottom(0)
    .left(left)
    .w(width)
    .h(BAR_ROOM)
    .on_mouse_down("left", (e, cx) => {
      cx.stop_propagation();
      press(e, cx);
    })
    .child(line(REST, `${t.dim}99`))
    .child(
      div()
        .id(`${id}-over`)
        .absolute()
        .inset_0()
        .opacity(held ? 1 : 0)
        .hover((s) => s.opacity(1))
        .active((s) => s.opacity(1))
        .child(line(HELD, t.muted)),
    )
    .when(held, (el) => el.child(dragCursor("arrow")));
}

// What the rows of a menu or a card keep free at their right while they scroll, for the bar: with the box's own 4px it's the
// 8px of every other list. Nothing in one that fits, whose rows end as far in as they start.
// Whether it fits is known once it's laid out, so a draw that got it wrong is followed by one more.
export function barRoom(t, scroll) {
  const room = () => (thumbAt(scroll) ? 4 : 0),
    now = room();
  if (t.motion instanceof Motion && !checking())
    t.motion.cx?.timer?.after(NEXT, (cx) => {
      if (room() !== now) cx.notify();
    });
  return now;
}

// How tall the fade is where a list goes on past its edge. Past the widest gap between two rows, so one that's cut in a gap
// still has a dimmed line at its end that says there's more.
export const FADE = 22;
// How tall the line is that a list can end on while there's more, like "2 more". The list fades into it.
export const END_LINE = 20;
// Which ends of a list have more past them, or null for one that fits.
export function moreAt(scroll) {
  const most = scroll.content_size().height - scroll.viewport_size().height,
    { y } = scroll.offset();
  return most < 1 ? null : { over: y >= 1, under: y <= most - 1 };
}
// The fade at both ends, into `color`, which is what the list is on. One row in a list of its own, as the bar is. In a list that
// runs to a box's round corners it's `round` too, and that far in, or its own corners would show past the box's.
const ROUND_IN = 6,
  ROUND = 12;
// Solid for the first of it, or the feet of a line that's almost gone show there as specks.
const SOLID = 0.25;
const edge = (from, to, at) =>
  Background.linear_gradient(180, Background.stop(from, at ? 0 : SOLID), Background.stop(to, at ? 1 - SOLID : 1));
const wordsAt = (scroll, lit, goesOn) =>
  // It covers what's under it, so there's none where the light is behind it.
  moreAt(scroll)?.under && Math.max(0, lit()) <= scroll.viewport_size().height - FADE - END_LINE
    ? goesOn?.says()
    : null;
const fade = (id, scroll, color, round, lit, filled, line, goesOn, whole) =>
  div()
    .absolute()
    .inset_0()
    .child(
      v_virtual_list(
        `${id}-more`,
        1,
        1,
        () => "more",
        () => {
          const size = viewport(scroll);
          if (!size) return [div().h(1)];
          const { width, height } = size,
            // Nothing in a list shorter than it, which would show the end of it alone, cut off. A closed one is: Herdr counts the
            // room under its rows twice where it has none, so it said there was more.
            { over, under } = (height >= FADE && moreAt(scroll)) || {},
            far = lit(),
            wide = width - (round ? 2 * ROUND_IN : 0),
            words = wordsAt(scroll, lit, goesOn),
            foot = height - (words ? END_LINE : 0),
            none = part(color, 0),
            from = Math.max(foot - FADE, Math.min(foot, whole(foot))),
            at = (end, y, fill, high = FADE) => {
              const card = filled?.(scroll.offset().y + (end === "under" ? height : 0));
              if (card && !line) return div();
              const el = div()
                .id(`${id}-${end}`)
                .absolute()
                .top(card && end === "under" ? height - 1 : y)
                .left(round ? ROUND_IN : 0)
                .w(wide);
              return card ? el.h(1).bg(line) : el.h(high).child(solid(box(0, 0, wide, high, round ? ROUND : 0), fill));
            };
          return [
            div()
              .relative()
              .h(1)
              .children([
                ...(over && far <= 0 ? [at("over", 0, edge(color, none, 0))] : []),
                ...(under && far <= height - FADE && foot > from
                  ? [at("under", from, edge(none, color, 1), foot - from)]
                  : []),
                ...(words
                  ? [div().id(`${id}-goes-on`).absolute().top(foot).left(0).w(width).h(END_LINE).bg(color).child(words)]
                  : []),
              ]),
          ];
        },
      ).size_full(),
    );

// Where a list's bar runs, which the drawn one and the one that takes the drags share.
const placed = ({ ends = /** @type {number | number[]} */ (0), right = 0, sideways = false, table = null }) => {
  // Keep the drag on a fixed track. Clip its thumb to the visible table, never into the blank
  // margin. If the margin would swallow a short thumb, keep the track inside both margins.
  const edge = table?.edge ?? 0;
  if (table && table.room ** 2 / (table.width + 2 * edge) < edge + LEAST) ends = edge;
  const [first, last] = both(ends);
  return {
    edge,
    ends,
    first,
    last,
    over: () =>
      sideways
        ? div().absolute().bottom(0).left(0).right(0).h(BAR_ROOM)
        : div().absolute().top(first).bottom(last).left(0).right(right),
  };
};
// What takes the drags and presses, unseen. `scrollBar` has it, unless what it draws is in a view of its own (`drags: false`): Herdr pairs a bar with
// its list by name within one view only, so from another the bar lit up and nothing moved (2026-12-29). Then this goes right after the list, in its
// view, with the same `id`, `scroll` and place. It has nothing that makes a turning mark beside it dear.
export function dragBar(
  id,
  scroll,
  { ends = /** @type {number | number[]} */ (0), right = 0, sideways = false, table = null } = {},
) {
  const { first, last, over } = placed({ ends, right, sideways, table });
  return over()
    .overflow_hidden()
    .opacity(UNSEEN)
    .child(
      div()
        .absolute()
        .top(sideways ? -STRIP : 0)
        .bottom(sideways ? -NUDGE : 0)
        .left(sideways ? first : 0)
        .right(sideways ? last : -NUDGE)
        .child(
          (sideways ? Scrollbar.horizontal(id) : Scrollbar.vertical(id))
            .mode("always")
            .viewport_from_layout()
            .when(table && first > 0, (el) => el.scroll_size(table.width, scroll.content_size().height))
            .when(!sideways && first + last !== 0 && thumbAt(scroll) !== null, (el) =>
              el.scroll_size(scroll.content_size().width, scroll.content_size().height - first - last),
            )
            .absolute()
            .inset_0(),
        ),
    );
}

// Goes after the list in a `relative()` box of its size: `id` and `scroll` are the list's own, and the list scrolls with
// `overflow_y_scroll()`. `right` is less than 0 for a bar past the list's side, like one whose
// rows end closer to it than 8px, and `ends` is how far it keeps from the list's own top and bottom, for a list that runs to a box's round corners, or both of those apart (`levelWith`). It shows while the pointer is on the list or drags the bar, and takes no room.
// `fades` is the color of what the list is on, for one in something that floats: it fades into that where there's more.
// `filled(y)` tells whether that position in the list cuts through a card rather than a gap or plain words.
// `stays` has the bar there without the pointer on the list, for one that can end with no other sign that it goes on: a card, and the agents,
// where the room between two groups is taller than the fade.
// `lit()` is how far down from its top the window's light is behind it, for a list in the sidebar: a fade there would lie over it as a gray band.
// `whole` says how far down the last row that's all there over a height ends, so the fade starts under it and dims no button in it.
// `goesOn` is a line of its own at the list's bottom edge while there's more under it: `says()` gives it, or null, and is asked on each frame, and
// `press(cx)` is a press on it. What it says takes no handlers, since it's in a list's row, where one would leave the list with no fade either.
export function scrollBar(
  t,
  id,
  scroll,
  {
    ends = /** @type {number | number[]} */ (0),
    right = 0,
    fades = null,
    filled = null,
    stays = false,
    sideways = false,
    table = null,
    lit = /** @returns {number} */ () => 0,
    goesOn = null,
    whole = /** @type {(foot: number) => number} */ (() => 0),
    drags = true,
  } = {},
) {
  const at = placed({ ends, right, sideways, table }),
    { edge, first, over } = at;
  ends = at.ends;
  // One row in a list of its own: Herdr asks for it on each frame, once the list has its place, so it's never a step behind.
  const thumb = (color, { wide, right }, name, drawn = (el) => el) =>
    v_virtual_list(
      `${id}-${name}`,
      1,
      1,
      () => "thumb",
      () => {
        const at = thumbAt(scroll, ends, sideways);
        if (at && table) {
          const left = edge - scroll.offset().x,
            start = first + at.top,
            clipped = Math.max(0, left + IN - start);
          at.top = start + clipped;
          at.height = Math.min(at.height - clipped, left + table.width - IN - at.top);
        }
        return [
          div()
            .relative()
            .h(1)
            .children(
              at
                ? [
                    drawn(div().id(`${id}-${name}-at`))
                      .absolute()
                      .map((el) =>
                        sideways
                          ? el
                              .left(at.top)
                              .top(BAR_ROOM - wide - right)
                              .w(at.height)
                              .h(wide)
                          : el.top(at.top).right(right).w(wide).h(at.height),
                      )
                      .rounded(wide / 2)
                      .bg(color),
                  ]
                : [],
            ),
        ];
      },
    ).size_full();
  const strip = () => (sideways ? div().absolute().inset_0() : div().absolute().top(0).bottom(0).right(0).w(STRIP));
  const seen = (el, rest = 1) =>
    el
      .opacity(0)
      .hover((s) => s.opacity(rest))
      .active((s) => s.opacity(1));
  // The wide one fades in and out from the list it's in, which Herdr asks for on each frame. A draw of the view for it would
  // draw all its rows each time the pointer crosses the bar, on its way to a card.
  const held = `${id}-bar-on`,
    own = t.motion instanceof Motion ? t.motion : null;
  own?.drawn.add(held); // So it's forgotten once the list goes, since Herdr never says the pointer left one that's gone.
  const faded = (el) => {
    const on = Boolean(own?.has(held));
    return el.opacity(on ? 1 : 0).transition("opacity", on ? LIT : UNLIT);
  };
  const wide = (name, how) => thumb(t.muted, HELD, name, how);
  return [
    ...(fades ? [fade(id, scroll, fades, first > 0, lit, filled, cut(t), goesOn, whole)] : []),
    ...(fades && goesOn
      ? [
          // Always there, and it lets a press through to the row under it while there's no line.
          div()
            .id(`${id}-goes-on-press`)
            .absolute()
            .left(0)
            .right(0)
            .bottom(0)
            .h(END_LINE)
            .on_mouse_down("left", (_e, cx) => {
              if (!wordsAt(scroll, lit, goesOn)) return;
              cx.stop_propagation();
              goesOn.press(cx);
            }),
        ]
      : []),
    ...(drags ? [dragBar(id, scroll, { ends, right, sideways, table })] : []),
    (stays || sideways ? over().id(`${id}-bar`) : seen(over().id(`${id}-bar`)))
      .child(strip().child(thumb(`${t.dim}99`, REST, "thumb")))
      .child(
        strip()
          .id(held)
          .on_hover((over) => {
            if (over) own?.over.add(held);
            else own?.over.delete(held);
          })
          .child(wide("wide", faded)),
      )
      // And there at once for as long as it's dragged, wherever the pointer goes.
      .child(seen(strip().id(`${id}-bar-held`), UNSEEN).child(wide("held"))),
  ];
}
