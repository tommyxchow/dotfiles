// The red of a card that needs you: a soft one, lighter toward the bottom, inside a fine edge of the
// same red. It was picked over the red with no edge, which has to be stronger to hold the card's shape.
// Draw it as the first children of a relative card with a clear border of 1, since Herdr draws a card's border over what's in it.

import { div, Background, PathBuilder } from "gpui-kit";
import { v_flex } from "gpui-base";
import { lookOf, mix } from "./shared/look.js";
import { DRAW, isStill } from "./shared/motion.js";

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
const over = (id, shown) =>
  div()
    .id(id)
    .absolute()
    .top(-1)
    .bottom(-1)
    .left(-1)
    .right(-1)
    .opacity(shown ? 1 : 0)
    .when(!isStill(), (e) => e.transition("opacity", DRAW));
// `radius` is the card's own. Once what it asked is `done` the red goes as its check is drawn, and the gray of any other card is left.
export const glow = (t, id, radius, done = false) => [
  over(`${id}-calm`, done).rounded(radius).bg(lookOf(t).card),
  over(`${id}-red`, !done)
    .rounded(radius)
    .border_1()
    .border_color(edgeRed(t))
    .child(red(t, radius - 1)),
];
function red(/** @type {Drawn} */ t, radius) {
  /** @type {Color[]} */
  const [top, bottom] = [`${t.needs}${TOP}`, `${t.needs}${BOTTOM}`],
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
