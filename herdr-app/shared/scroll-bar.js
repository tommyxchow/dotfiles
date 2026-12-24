// The scroll bar of every list of ours. Herdr's own has square ends and no setting for them, and a mod can't scroll to an
// exact place, which a drag needs. So Herdr's stays, unseen, and takes the drags and presses, with ours drawn over it.
import { div } from "gpui-kit";
import { Scrollbar, v_virtual_list } from "gpui-base";
import { checking } from "herdr";
import { LIT, Motion, NEXT, UNLIT } from "./motion.js";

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

// Where the bar is, from the top of what it runs in, which is `ends` shorter than the list at both. Null for a list that fits.
export function thumbAt(scroll, ends = 0) {
  const room = scroll.viewport_size().height,
    all = scroll.content_size().height,
    most = all - room;
  if (most < 1) return null;
  const run = room - 2 * ends,
    long = Math.min(run, Math.max(LEAST, (run * run) / (all - 2 * ends)));
  return { top: (run - long) * Math.min(1, scroll.offset().y / most) + IN, height: long - 2 * IN };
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

// Goes after the list in a `relative()` box of its size: `id` and `scroll` are the list's own, and the list scrolls with
// `overflow_y_scroll()`. `right` is less than 0 for a bar past the list's side, like one whose
// rows end closer to it than 8px, and `ends` is how far it keeps from the list's own top and bottom, for a list that runs to a box's round corners. It shows while the pointer is on the list or drags the bar, and takes no room.
export function scrollBar(t, id, scroll, { ends = 0, right = 0 } = {}) {
  const over = () => div().absolute().top(ends).bottom(ends).left(0).right(right);
  // One row in a list of its own: Herdr asks for it on each frame, once the list has its place, so it's never a step behind.
  const thumb = (color, { wide, right }, name, drawn = (el) => el) =>
    v_virtual_list(
      `${id}-${name}`,
      1,
      1,
      () => "thumb",
      () => {
        const at = thumbAt(scroll, ends);
        return [
          div()
            .relative()
            .h(1)
            .children(
              at
                ? [
                    drawn(div().id(`${id}-${name}-at`))
                      .absolute()
                      .top(at.top)
                      .right(right)
                      .w(wide)
                      .h(at.height)
                      .rounded(wide / 2)
                      .bg(color),
                  ]
                : [],
            ),
        ];
      },
    ).size_full();
  const strip = () => div().absolute().top(0).bottom(0).right(0).w(STRIP);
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
    over()
      .overflow_hidden()
      .opacity(UNSEEN)
      .child(
        div()
          .absolute()
          .top(0)
          .bottom(0)
          .left(0)
          .right(-NUDGE)
          .child(
            Scrollbar.vertical(id)
              .mode("always")
              .viewport_from_layout()
              .when(ends > 0 && thumbAt(scroll) !== null, (el) =>
                el.scroll_size(scroll.content_size().width, scroll.content_size().height - 2 * ends),
              )
              .absolute()
              .inset_0(),
          ),
      ),
    seen(over().id(`${id}-bar`))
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
