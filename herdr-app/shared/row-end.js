// The end of a row: a quiet fact, like when it was, and in the same spot what you'd do once you've settled on that one row, like
// dismissing it or opening its doc. The fact gives way while the pointer is on the row, so nothing moves, and the
// keyboard has a stop of its own there, which shows the button too. It has to be in the row's right-click menu as well: a touch
// screen has no pointer to rest, and a long press opens that menu. What waits on you, failed or can't be undone doesn't go here.

import { div, svg } from "gpui-kit";
import { ICON, lookOf, nested } from "./look.js";
import { NO_FILL, lights, shy } from "./motion.js";
import { tipOn } from "./tip.js";

// What such a button and its row in the menu both say, and the last doc waved off from its menu, { path, at }, so the sidebar offers Undo there.
export const WAVE_OFF = "Don't show this here again",
  REVISIT = "Open its doc at this question",
  PIN = "Pin to the top",
  UNPIN = "Unpin",
  WAVED = "tc.reads.waved";

// The button is this much past its line on every side, and so as far from the row's edges as it's round.
const PAST = 4;

// `by` is what the row's highlight is called, `rest` the fact or null, and `line` how tall the line it ends is. `keeps` has the button there
// without the pointer, like while it says Copied.
export function trade(t, by, rest, { id, icon, tip, does, line, keeps = false }) {
  const size = line + PAST,
    radius = nested(lookOf(t).corner, PAST),
    press = (cx) => {
      cx.stop_propagation();
      does(cx);
    },
    spot = () =>
      div()
        .absolute()
        .top(-PAST / 2)
        .right(-PAST)
        .flex()
        .items_center()
        .justify_center()
        .rounded(radius),
    glyph = () => svg(icon).size(ICON).flex_none();
  // Placed by the box around it, since a highlight makes what it's on `relative`.
  const button = spot()
    .size(size)
    .child(
      div()
        .id(id)
        .size_full()
        .flex()
        .items_center()
        .justify_center()
        .rounded(radius)
        .cursor_pointer()
        .text_color(t.muted)
        .map(tipOn(t, id, tip))
        .map(lights(t, id, { radius, color: t.selected }))
        .hover((s) => s.text_color(t.foreground))
        .on_click((_e, cx) => press(cx))
        .child(glyph()),
    );
  // Herdr doesn't say when the keyboard gets here, so this has a drawing of its own, over all of the fact. It has no size until
  // then: an unseen button takes no press, and one there would give this the keyboard, so the next Enter would do it.
  const stop = div()
    .absolute()
    .top(-PAST / 2)
    .left(-PAST)
    .right(-PAST)
    .h(size)
    .flex()
    .justify_end()
    .child(
      div()
        .id(`${id}-stop`)
        .size(0)
        .flex()
        .flex_none()
        .items_center()
        .justify_end()
        .pr(PAST / 2) // Where the button has its icon.
        .overflow_hidden()
        .rounded(radius)
        .role("button")
        .accessibility_label(tip)
        .tab_index(0)
        .focus((s) => s.w_full().h(size).border(2).border_color(t.focus).bg(t.raised))
        .on_key_down((e, cx) => {
          if (e.is_held || (e.key !== "enter" && e.key !== "space")) return;
          press(cx);
        })
        .child(glyph().text_color(t.foreground)),
    );
  return div()
    .relative()
    .flex_none()
    .h(line)
    .min_w(rest ? 0 : ICON)
    .children(rest ? [keeps ? rest.opacity(0) : shy(t, by, rest, { gives: true })] : [])
    .child(stop)
    .child(keeps ? button : shy(t, by, div().id(`${id}-spot`).absolute().inset_0().child(button)));
}
