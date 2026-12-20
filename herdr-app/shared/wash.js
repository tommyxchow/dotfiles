// A little color behind the top of a page or a section, fading out downward. Draw it as the
// first child of a relative box, so the words sit on it and it scrolls away with them.

import { div, Background, PathBuilder } from "gpui-kit";

const RECT = PathBuilder.fill().move_to(0, 0).line_to("100%", 0).line_to("100%", "100%").line_to(0, "100%").close().build();
export const wash = (color, height) => div().absolute().top(0).left(0).right(0).h(height)
  .child(globalThis.window.paint_path(RECT, Background.linear_gradient(180, Background.stop(`${color}14`, 0), Background.stop(`${color}00`, 1))).size_full());

// Red while something needs the person, green once nothing does. These are for the tint and for
// marks; words in red take t.ansi9, which reads better as text.
export const needsHue = (t, needs) => (needs ? t.blocked : t.ansi2);
