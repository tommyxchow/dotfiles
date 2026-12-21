// The search box over the list of docs and over Activity, in the look of the sidebar's "Search or run":
// a filled strip with no edge, which gets one while it's typed in. `found` is how many matched, or null
// with nothing typed, and `clear` empties it.

import { div, svg } from "gpui-kit";
import { Input } from "gpui-base";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { figures } from "./shared/figures.js";
import { lit } from "./shared/motion.js";

export function searchBox(t, id, input, focused, { found = null, clear } = {}) {
  return div().id(id).h(ROW).pl(8).pr(found === null ? 8 : 3).flex_none().flex().items_center().gap(7).rounded(RADIUS).border_1()
    .border_color(focused ? t.accent : `${t.accent}00`).bg(focused ? t.background : t.hover).when(!focused, (e) => e.hover((s) => s.bg(t.selected)))
    .child(svg("mods/tc-docs/search.svg").size(ICON).flex_none().text_color(focused ? t.foreground : t.dim))
    .child(div().flex_1().min_w(0).h_full().child(Input.new(input).h_full().w_full().text_size(TEXT).text_color(t.foreground)))
    .when(found !== null, (e) => e.child(div().id(`${id}-count`).flex_none().text_size(TEXT).text_color(found ? t.dim : t.ansi9).child(figures(String(found), TEXT)))
      .child(lit(t, `${id}-clear`, div(), { radius: RADIUS - 2, color: t.selected, press: t.selected }).size(20).flex_none().flex().items_center().justify_center().cursor_pointer().text_color(t.dim).hover((s) => s.text_color(t.foreground)).tooltip("Clear (Escape)")
        .on_click((_e, cx) => { cx.stop_propagation(); clear(cx); cx.notify(); }).child(svg("mods/tc-docs/x.svg").size(12))));
}
