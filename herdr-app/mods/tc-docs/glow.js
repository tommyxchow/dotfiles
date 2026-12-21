// The red beside the dot of a card that needs you, fading out before its buttons, over the card's own
// gray. It was picked over a flat red box, and is the one gradient on a card. Draw it as the first child
// of a relative card.

import { div, Background, PathBuilder } from "gpui-kit";
import { v_flex } from "gpui-base";
import { mix } from "./shared/wash.js";

// Herdr rounds a fill and not a painted shape, and a shape's points are in px from the top left or a
// share of its box, so the left corners take a strip of their own at each end, as tall as they are round.
const from = (x, y) => PathBuilder.fill().move_to(x, y);
const strips = {
  top: (r) => from(0, "100%").curve_to(r, 0, 0, 0).line_to("100%", 0).line_to("100%", "100%"),
  middle: () => from(0, 0).line_to("100%", 0).line_to("100%", "100%").line_to(0, "100%"),
  bottom: (r) => from(0, 0).curve_to(r, "100%", 0, "100%").line_to("100%", "100%").line_to("100%", 0),
};
// The page with a fifth of the red in it and solid at the dot, since a see-through red over the gray
// goes muddy in light.
const RED = 0.2, REACH = 0.62; // Gone before "Mark done" where that sits beside the ask.

export function glow(t, radius) {
  const color = mix(t.background, t.blocked, RED);
  const fill = Background.linear_gradient(90, Background.stop(color, 0), Background.stop(`${color}00`, REACH));
  const paint = (end) => globalThis.window.paint_path(strips[end](radius).close().build(), fill).size_full();
  return v_flex().absolute().top(0).bottom(0).left(0).right(0)
    .child(div().h(radius).flex_none().child(paint("top"))).child(div().flex_1().min_h(0).child(paint("middle"))).child(div().h(radius).flex_none().child(paint("bottom")));
}
