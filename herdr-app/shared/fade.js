// tc's scroll-edge fade, for tc-side's lists and the file lists of tc-changes and tc-files. A
// clipped edge fades while more sits past it, as an overlay that takes no room and moves nothing.

import { div } from "gpui-kit";
import { v_flex } from "gpui-base";

// Most of a file row, so the row at the cut always fades.
export const FADE_PX = 24;
// Long enough to see it ease, short enough to be done before the next turn of the wheel.
const EASE = { duration: 150, easing: "ease-out" };

// One solid line per pixel rather than a gradient: Herdr dithers every gradient, which on the
// empty part of a list drew a faint checkered strip a step off the surface, plain on an OLED.
// Curved, so it's solid only at the cut and lands softly where the rows are clear.
const lines = new Map();
function alphas(size) {
  if (!lines.has(size)) lines.set(size, Array.from({ length: size }, (_, i) => Math.round(255 * (1 - (i + 0.5) / size) ** 1.5).toString(16).padStart(2, "0")));
  return lines.get(size);
}
// Drawn at both edges even when neither is cut, since a transition needs something to start from.
function fade(color, edge, size, on, eased) {
  const down = alphas(size);
  return v_flex().id(`fade-${edge}`).absolute().left(0).right(0).h(size)
    .when(edge === "top", (el) => el.top(0)).when(edge === "bottom", (el) => el.bottom(0))
    .opacity(on ? 1 : 0).when(eased, (el) => el.transition("opacity", EASE))
    .children((edge === "top" ? down : down.toReversed()).map((alpha) => div().h(1).flex_none().bg(`${color}${alpha}`)));
}

// Which edges have more past them, like "top bottom". The sizes are the last layout's, so a
// render after rows or size change reads them a frame late; each panel's timer compares this
// against what was drawn and redraws on a change.
export function fadeEdges(scroll) {
  const at = scroll.offset().y, shown = scroll.viewport_size().height, whole = scroll.content_size().height;
  // A pixel of give at both ends, so a list nudged 1px (or a fraction from zoom) draws no fade.
  return [at > 1 && "top", at + shown < whole - 1 && "bottom"].filter(Boolean).join(" ");
}

// Runs `check` once a wheel's scroll has landed. Its own handler still reads the place the list
// was before, so a check made there missed the last turn and left it to the panel's slow timer.
// Two frames at 60Hz, since the layout it waits for can take one.
export const afterScroll = (cx, check) => cx.timer.after(32, check);

// The fades for a list drawn into `color`, the surface it sits on as a hex theme color, shown at
// the edges `fadeEdges` named and eased in and out as those change. `size` is how far each
// reaches in; a list of tall rows takes more, so a cut that falls in a row's padding still fades
// text. Not `eased` in what opens over the page, where Herdr leaves the easing at its start and none shows.
export const fades = (color, edges, size = FADE_PX, eased = true) => ["top", "bottom"].map((edge) => fade(color, edge, size, edges.split(" ").includes(edge), eased));
