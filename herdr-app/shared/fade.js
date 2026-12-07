// tc's scroll-edge fade, for tc-side's lists, tc-changes' file list and Plan view, and the
// panels' session strip, which scrolls sideways. A clipped edge fades while more sits past it, as an overlay that takes no room
// and moves nothing. `window` from "herdr" shadows the global one that paints.

import { div, Background, PathBuilder } from "gpui-kit";

export const FADE_PX = 16;
const FADE_RECT = PathBuilder.fill().move_to(0, 0).line_to("100%", 0).line_to("100%", "100%").line_to(0, "100%").close().build();
// A stop's position is a fraction from 0 to 1, though the kit's types call it a percentage.
// The gradient's angle runs from the edge into the list: 180 points down from the top edge.
const ANGLE = { top: 180, bottom: 0, left: 90, right: 270 };
function fade(color, edge, size, solid) {
  const toward = Background.linear_gradient(ANGLE[edge], Background.stop(color, solid / size), Background.stop(`${color}00`, 1));
  const side = edge === "left" || edge === "right";
  return div().absolute()
    .when(!side, (el) => el.left(0).right(0).h(size)).when(side, (el) => el.top(0).bottom(0).w(size))
    .when(edge === "top", (el) => el.top(0)).when(edge === "bottom", (el) => el.bottom(0))
    .when(edge === "left", (el) => el.left(0)).when(edge === "right", (el) => el.right(0))
    .child(globalThis.window.paint_path(FADE_RECT, toward).size_full());
}

// Which edges have more past them, like "top bottom", or "left right" for a list that
// scrolls sideways (`axis` "x"). The sizes are the last layout's, so a render after rows or
// size change reads them a frame late; each panel's timer compares this against what was
// drawn and redraws on a change.
export function fadeEdges(scroll, axis = "y") {
  const across = axis === "x";
  const at = across ? scroll.offset().x : scroll.offset().y;
  const shown = across ? scroll.viewport_size().width : scroll.viewport_size().height;
  const whole = across ? scroll.content_size().width : scroll.content_size().height;
  // A pixel of give at both ends, so a list nudged 1px (or a fraction from zoom) draws no fade.
  const atStart = at <= 1;
  const atEnd = at + shown >= whole - 1;
  return [!atStart && (across ? "left" : "top"), !atEnd && (across ? "right" : "bottom")].filter(Boolean).join(" ");
}

// The fades for the edges `fadeEdges` named when the list was drawn, into `color`: the
// surface the list sits on, as a hex theme color. `size` is how far each reaches in; a list
// of tall rows or wide chips takes more, so a cut that falls in a row's padding still fades text.
// The outer `solid` px stay the surface's color, hiding a sliver of content at the edge.
export const fades = (color, edges, size = FADE_PX, solid = 0) => edges.split(" ").filter(Boolean).map((edge) => fade(color, edge, size, solid));
