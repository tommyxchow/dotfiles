// A little color behind the top of a page or a section, fading out downward. Draw it as the
// first child of a relative box, so the words sit on it and it scrolls away with them.

import { div, Background, PathBuilder } from "gpui-kit";
export { mix } from "./look.js";

const RECT = PathBuilder.fill().move_to(0, 0).line_to("100%", 0).line_to("100%", "100%").line_to(0, "100%").close().build();
// `strength` is its alpha at the top, in hex: 8%, unless it is too short to show at that.
export const wash = (color, height, strength = "14") => div().absolute().top(0).left(0).right(0).h(height)
  .child(globalThis.window.paint_path(RECT, Background.linear_gradient(180, Background.stop(`${color}${strength}`, 0), Background.stop(`${color}00`, 1))).size_full());

// Red while something needs the person, green once nothing does. These are for the tint and for
// marks; words in red take t.needs_words, which reads better as text.
export const needsHue = (t, needs) => (needs ? t.needs : t.finished);
