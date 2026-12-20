// The search box over the list of docs and over Activity.

import { div, svg } from "gpui-kit";
import { Input } from "gpui-base";

export const searchBox = (t, id, input, focused) => div().id(id).h(30).px(9).flex_none().flex().items_center().gap(7).rounded(7).border_1().border_color(focused ? t.accent : `${t.dim}cc`)
  .child(svg("mods/tc-docs/search.svg").size(13).flex_none().text_color(t.dim))
  .child(Input.new(input).h_full().w_full().text_size(13).text_color(t.foreground));
