// tc's scroll-edge fade for the file list and the Plan view, copied from tc-side/tc.js
// since each mod is its own folder. A clipped edge fades while more of the list sits
// past it, as an overlay that takes no room and moves nothing. Here it fades into
// `background`, the surface the tc layout's sheet and a Changes tab both draw on.
// `window` from "herdr" shadows the global one that paints.

import { div, Background, PathBuilder } from "gpui-kit";

const FADE_PX = 16;
const FADE_RECT = PathBuilder.fill().move_to(0, 0).line_to("100%", 0).line_to("100%", "100%").line_to(0, "100%").close().build();
// A stop's position is a fraction from 0 to 1, though the kit's types call it a percentage.
function fade(t, edge) {
  const toward = Background.linear_gradient(edge === "top" ? 180 : 0, Background.stop(t.background, 0), Background.stop(`${t.background}00`, 1));
  return div().absolute().left(0).right(0).h(FADE_PX).when(edge === "top", (el) => el.top(0)).when(edge === "bottom", (el) => el.bottom(0))
    .child(globalThis.window.paint_path(FADE_RECT, toward).size_full());
}

// Which edges have more past them, like "top bottom". The sizes are the last layout's,
// so a render after rows or height change reads them a frame late; the panel's timer
// compares this against what was drawn and redraws on a change.
export function fadeEdges(scroll) {
  const y = scroll.offset().y;
  const atEnd = y + scroll.viewport_size().height >= scroll.content_size().height - 1;
  return [y > 0 && "top", !atEnd && "bottom"].filter(Boolean).join(" ");
}

// The fades for the edges `fadeEdges` named when the list was drawn.
export const fades = (t, edges) => edges.split(" ").filter(Boolean).map((edge) => fade(t, edge));
