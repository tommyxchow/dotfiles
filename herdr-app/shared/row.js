// A row of a list: a file, an agent, a doc. Picked or open, it keeps the stronger fill under the pointer
// too, so "this is the one" and "you're pointing here" never look alike, and its name never turns bolder,
// which would shift it. The gap under it is matched inside its top, so an icon still centers on a whole pixel. This one keeps its hover style, since a row of a virtual list takes no handlers.
// `hovers` off is for a list where pointing at a row picks it, so there's only ever one lit.

import { h_flex } from "gpui-base";
import { ROW, lookOf } from "./look.js";

export function row(t, on = false, { hovers = true } = {}) {
  const { corner, apart } = lookOf(t);
  return h_flex()
    .h(ROW - apart)
    .mb(apart)
    .pt(apart)
    .flex_none()
    .px(8)
    .gap(7)
    .items_center()
    .rounded(corner)
    .cursor_pointer()
    .when(on, (e) => e.bg(t.selected))
    .when(hovers, (e) => e.hover((s) => s.bg(on ? t.selected : t.hover)))
    .active((s) => s.bg(t.selected));
}
