// The end of a row: a quiet fact, like when it was, and in the same spot what you'd do once you've settled on that one row, like
// dismissing it or opening its doc. The fact gives way while the pointer is on the row, so nothing moves, and the
// keyboard has a stop of its own there, which shows the button too. It has to be in the row's right-click menu as well: a touch
// screen has no pointer to rest, and a long press opens that menu. What waits on you, failed or can't be undone doesn't go here.

import { div, svg } from "gpui-kit";
import { ICON, lookOf, nested } from "./look.js";
import { panelKeys, NO_FILL, lights, shy } from "./motion.js";
import { tipOn } from "./tip.js";

// What such a button and its row in the menu both say, and the last doc waved off from its menu, { path, at }, so the sidebar offers Undo there.
export const WAVE_OFF = "Don't show this here again",
  REVISIT = "Open its doc at this question",
  PIN = "Pin to the top",
  UNPIN = "Unpin",
  WAVED = "tc.reads.waved";

// The button is this much past its line on every side, and so as far from the row's edges as it's round.
const PAST = 4,
  EDGE = 2; // Of the line around the keyboard's.

// `by` is what the row's highlight is called, or null where only `keeps` says when, `rest` the fact or null, and `line` how tall the line it ends is. `keeps` has the button there
// without the pointer, like while it says Copied. With `sign` what comes is no button but only the icon, for a row whose own press does it
// and whose icon says where that goes: the row takes the press, and its card stays up. `stops` is off where the list draws the
// keyboard's stop itself (`keyStop`), over a ring that turns there.
export function trade(
  t,
  by,
  rest,
  { id, icon, tip, does, line, keeps = false, sign = false, px = ICON, stops = true },
) {
  const size = line + PAST,
    radius = nested(lookOf(t).corner, PAST),
    spot = () =>
      div()
        .absolute()
        .top(-PAST / 2)
        .right(-PAST)
        .flex()
        .items_center()
        .justify_center()
        .rounded(radius),
    glyph = () => svg(icon).size(px).flex_none();
  // Placed by the box around it, since a highlight makes what it's on `relative`.
  const button = sign
    ? spot().size(size).text_color(t.muted).child(glyph())
    : spot()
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
            .on_click((e, cx) => pressed(cx, does, e))
            .child(glyph()),
        );
  return div()
    .relative()
    .flex_none()
    .h(line)
    .min_w(rest ? 0 : ICON)
    .children(rest ? [keeps ? rest.opacity(0) : shy(t, by, rest, { gives: true })] : [])
    .children(stops ? [keyStop(t, { id, icon, tip, does, line, px })] : [])
    .child(keeps ? button : shy(t, by, div().id(`${id}-spot`).absolute().inset_0().child(button)));
}
const pressed = (cx, does, e = null) => {
  cx.stop_propagation();
  does(cx, e);
};

// What Enter and Space do there.
const entered = (t, does) =>
  panelKeys(t, (e, cx) => {
    if (e.is_held || (e.key !== "enter" && e.key !== "space")) return;
    pressed(cx, does);
  });

// Herdr doesn't say when the keyboard gets there, so this has a drawing of its own, over all of the fact. It has no size until
// then: an unseen button takes no press, and one there would give this the keyboard, so the next Enter would do it.
// It goes in a box as wide as the fact and as tall as `line`. With `bare` it's only a line around the fact, for one that never gives way.
export const keyStop = (t, { id, icon, tip, does, line, px = ICON, bare = false }) => {
  const size = line + PAST;
  return div()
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
        .pr((size - px) / 2 - EDGE) // Where the button has its icon.
        .overflow_hidden()
        .rounded(nested(lookOf(t).corner, PAST))
        .role("button")
        .accessibility_label(tip)
        .tab_index(0)
        .focus((s) =>
          s
            .w_full()
            .h(size)
            .border(EDGE)
            .border_color(t.focus)
            .when(!bare, (s) => s.bg(t.raised)),
        )
        .map(entered(t, does))
        .children(bare ? [] : [svg(icon).size(px).flex_none().text_color(t.foreground)]),
    );
};

// The same on something that's pressed as a whole, like a row, a card or a link: a line around all of it, `past` its words on every side. It goes in
// that, which has to be `relative`. `came` is called once Tab brought the keyboard there, so the page can come along.
export const stopAround = (t, { id, tip, does, came = null, past = 0, radius = lookOf(t).corner }) =>
  div()
    .absolute()
    .inset(-past)
    .child(
      div()
        .id(`${id}-stop`)
        .size(0)
        .rounded(radius)
        .role("button")
        .accessibility_label(tip)
        .tab_index(0)
        .focus((s) => s.size_full().border(EDGE).border_color(t.focus))
        .on_key_up((e, cx) => {
          if (e.key === "tab") came?.(cx); // The key went down where the keyboard was before.
        })
        .map(entered(t, does)),
    );
