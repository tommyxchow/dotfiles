// A panel's state line, like "Loading changes…", "No files here" or an error, drawn where the
// first row of the list it stands in for would be: inside the list's 6px padding, in a row's
// height with its 8px inset. Its text then starts and centers where a row's does, so the
// line doesn't sit lower or further in than the rows that replace it. A long error wraps and
// the slot grows with it. `way`, a button, is the one way on, under the words: clear what was
// searched, try again, or see what does have something in it.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { TEXT, ROW } from "./look.js";
import { pretty } from "./pretty.js";

export function notice(text, color, way = null) {
  return div()
    .flex_none()
    .p(6)
    .child(
      h_flex()
        .min_h(ROW)
        .px(8)
        .items_center()
        .text_size(TEXT)
        .text_color(color)
        .child(div().min_w(0).child(pretty(text))),
    )
    .when(Boolean(way), (el) => el.child(h_flex().px(8).pt(4).child(way)));
}

// What was searched for, in quotes, as an empty list says it back. A pasted paragraph is cut, since its first words
// are enough to know it by.
const SAID = 60;
export const quoted = (words) => {
  const said = [...words.trim().replace(/\s+/g, " ")];
  return `“${
    said.length > SAID
      ? `${said
          .slice(0, SAID - 1)
          .join("")
          .trimEnd()}…`
      : said.join("")
  }”`;
};

// What failed, then why in the program's own words.
export const failed = (what, error) => `${what}. ${String(error?.message ?? error).replace(/^Error: /, "")}`;
