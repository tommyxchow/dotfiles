// The card that resting the pointer on a row opens, for what is worth more than a line: a
// tooltip is one plain string with no layout, so it stays the way to name an icon button.

import { v_flex, HoverCard } from "gpui-base";
import { TEXT, CARD_RADIUS } from "./look.js";

// Wide enough for a sentence to run about eight words a line, and narrower than a half-window pane.
const WIDTH = 340;
// Past the 8px a sidebar keeps beside its rows, and 4 more, as the card above a row keeps.
const BESIDE = 12;

// `trigger` keeps its own clicks, and takes no tooltip, which would open as well. The card opens
// above it, or with `beside` to its right, where a sidebar's card covers none of the rows around it.
// Every draw builds the content, open or not, so in a long list give a card to the hovered row only.
// The kit owns when it opens and closes, and never says that it did.
export function hoverCard(id, t, trigger, content, { width = WIDTH, beside = false } = {}) {
  return HoverCard.new(`${id}-card`).anchor(beside ? "left_center" : "bottom_left").trigger(trigger)
    .content(v_flex().w(width).when(beside, (el) => el.ml(BESIDE)).when(!beside, (el) => el.mb(4)).px(14).py(12).gap(8).rounded(CARD_RADIUS).border_1().border_color(t.border).bg(t.popover).shadow_lg()
      .text_size(TEXT).line_height(1.45).text_color(t.foreground).child(content));
}
