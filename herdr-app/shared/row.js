// A row of a list: a file, an agent, a doc. Pointed at, picked, picked and pointed at, and pressed each have a fill of their own,
// each stronger than the last, so "this is the one" and "you're pointing here" never look alike, and its name never turns bolder,
// which would shift it. The gap under it is matched inside its top, so an icon still centers on a whole pixel. This one keeps its hover style, since a row of a virtual list takes no handlers.
// `hovers` off is for a list where pointing at a row picks it, so there's only ever one lit.

import { h_flex } from "gpui-base";
import { div } from "gpui-kit";
import { ICON_GAP } from "./ink.js";
import { ICON, ROW, distance, lookOf } from "./look.js";

// A sidebar row, also used for Activity on Home. Keep the icon and gap in one box to avoid rounding twice at 125%. GAP is between everything else in it.
export const GAP = 8,
  INDENT_PX = ICON + ICON_GAP,
  LINE_PX = 18;
export const iconFirst = (icon) => div().flex_none().w(INDENT_PX).mr(-GAP).child(icon);
export const line = (text) => div().h(LINE_PX).line_height(`${LINE_PX}px`).truncate().child(text);

export function row(t, on = false, { hovers = true } = {}) {
  const { corner, apart, onOver, press } = lookOf(t);
  return h_flex()
    .h(ROW - apart)
    .mb(apart)
    .pt(apart)
    .flex_none()
    .px(distance.side)
    .gap(distance.icon)
    .items_center()
    .rounded(corner)
    .cursor_pointer()
    .when(on, (e) => e.bg(t.selected))
    .when(hovers, (e) => e.hover((s) => s.bg(on ? onOver : t.hover)))
    .active((s) => s.bg(press));
}
