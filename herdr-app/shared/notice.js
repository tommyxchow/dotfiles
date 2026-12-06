// A panel's state line, like "Loading changes…", "No files" or an error, drawn where the
// first row of the list it stands in for would be: inside the list's 6px padding, in a row's
// 28px with the row's 8px inset. Its text then starts and centers where a row's does, so the
// line doesn't sit lower or further in than the rows that replace it. A long error wraps and
// the slot grows with it.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";

export function notice(text, color) {
  return div().flex_none().p(6)
    .child(h_flex().min_h(28).px(8).items_center().text_size(12).text_color(color)
      .child(div().min_w(0).child(text)));
}
