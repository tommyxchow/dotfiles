// A panel's state line, like "Loading changes…", "No files here" or an error, drawn where the
// first row of the list it stands in for would be: inside the list's 6px padding, in a row's
// height with its 8px inset. Its text then starts and centers where a row's does, so the
// line doesn't sit lower or further in than the rows that replace it. A long error wraps and
// the slot grows with it. `way`, a button, is the one way on, under the words: clear what was
// searched, try again, or see what does have something in it.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { TEXT, ROW, ICON } from "./look.js";
import { markOf } from "./notices.js";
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
        .child(
          div()
            .min_w(0)
            .child(typeof text === "string" ? pretty(text) : text),
        ),
    )
    .when(Boolean(way), (el) => el.child(h_flex().px(8).pt(4).child(way)));
}

// The same line for something that failed, drawn as a notice about it is: a red sign, then what failed, and why in gray under that. So the
// sign alone is red, and a long reason stays easy to read.
export function trouble(t, text, way = null) {
  const [what, ...why] = text.split(". ");
  return notice(
    withSign(
      t,
      v_flex()
        .gap(2)
        .child(pretty(why.length ? what : text))
        .when(why.length > 0, (el) =>
          el.child(
            div()
              .text_color(t.muted)
              .child(pretty(why.join(". "))),
          ),
        ),
    ),
    t.foreground,
    way &&
      h_flex()
        .pl(ICON + GAP)
        .child(way),
  );
}
// The sign by itself, for a line made of pieces.
export function failSign(t) {
  const [icon, color] = markOf({ level: "error" });
  return svg(icon).size(ICON).flex_none().text_color(color(t));
}
// The sign of what failed before `words`, level with their first line, which is `line` tall.
const GAP = 8;
export function withSign(t, words, line = 20) {
  return h_flex()
    .items_start()
    .gap(GAP)
    .child(failSign(t).mt((line - ICON) / 2))
    .child(div().flex_1().min_w(0).child(words));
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
