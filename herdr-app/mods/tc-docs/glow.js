// The red of a card that needs you: a soft one, lighter toward the bottom, inside a fine edge of the
// same red. It was picked over the red with no edge, which has to be stronger to hold the card's shape.
// Draw it as the first child of a relative card, whose border is EDGE of the red.

import { div, Background, PathBuilder } from "gpui-kit";
import { v_flex } from "gpui-base";
import { mix } from "./shared/look.js";

const EDGE = 0.27,
  TOP = "26",
  BOTTOM = "0a"; // 15% of the red, down to 4%: a softer red needs a bit more of it to stand out from the gray cards.
const RECT = PathBuilder.fill()
  .move_to(0, 0)
  .line_to("100%", 0)
  .line_to("100%", "100%")
  .line_to(0, "100%")
  .close()
  .build();

export const edgeRed = (t) => mix(t.background, t.needs, EDGE);

// Herdr rounds a plain fill and not a gradient, so the ends are a rounded box each, cut to the half
// that shows, and the gradient runs between them. That way the card can be any height.
export function glow(t, radius) {
  const top = `${t.needs}${TOP}`,
    bottom = `${t.needs}${BOTTOM}`,
    end = (color) =>
      div()
        .w_full()
        .h(radius * 2)
        .rounded(radius)
        .bg(color),
    half = () => div().h(radius).flex_none().overflow_hidden();
  return v_flex()
    .absolute()
    .top(0)
    .bottom(0)
    .left(0)
    .right(0)
    .child(half().child(end(top)))
    .child(
      div()
        .flex_1()
        .min_h(0)
        .child(
          globalThis.window
            .paint_path(RECT, Background.linear_gradient(180, Background.stop(top, 0), Background.stop(bottom, 1)))
            .size_full(),
        ),
    )
    .child(half().child(end(bottom).mt(-radius)));
}
