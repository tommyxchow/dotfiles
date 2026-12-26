// A line of a search's result with the found words on the editor's yellow, for every list that shows some.

import { div } from "gpui-kit";
import { textPx } from "./lines.js";
import { lookOf } from "./look.js";

// `spots` are the found parts of `text`, as [from, to] in order (spotsIn in words.js). The part after the last one takes the ellipsis, so one too
// far right to show in `room` pixels isn't marked.
export function withMarks(t, text, spots, { size, room, px = textPx }) {
  const line = div().min_w(0).truncate(),
    fits = px(text, size) <= room,
    shown = spots.filter(([, to]) => fits || px(text.slice(0, to), size) + size < room);
  if (!shown.length) return line.child(text);
  return line.flex().children([
    ...shown.flatMap(([from, to], i) => [
      div()
        .flex_none()
        .child(text.slice(shown[i - 1]?.[1] ?? 0, from)),
      div().flex_none().rounded(4).bg(lookOf(t).marks.found.fill).text_color(t.foreground).child(text.slice(from, to)),
    ]),
    div()
      .min_w(0)
      .truncate()
      .child(text.slice(shown.at(-1)[1])),
  ]);
}
// The same for words that may take several lines: each word is a box by itself, so they break where they would without marks.
export function wrapMarked(t, text, spots) {
  const parts = [];
  let from = 0;
  const words = (piece) =>
    parts.push(...(piece.match(/\s+|\S+\s*/g) ?? []).map((word) => div().flex_none().child(word)));
  for (const [at, to] of spots) {
    words(text.slice(from, at));
    parts.push(
      div().flex_none().rounded(4).bg(lookOf(t).marks.found.fill).text_color(t.foreground).child(text.slice(at, to)),
    );
    from = to;
  }
  words(text.slice(from));
  return div().flex().flex_wrap().children(parts);
}
