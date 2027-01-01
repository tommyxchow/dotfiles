// The sidebar as one raised panel in the window's frame, with the light behind it (window-light.js). It's four blocks of two mods, so each draws its
// own slice of the panel: the same box at its place in the window, of which the block shows its part.
//
// The panel lets some of the light through at its top and none from a third down, so words further down stand on a plain color. With Pane gaps
// off there's no frame: the panel fills the sidebar, square, and the light is behind it all the same. Folded, with gaps, there's no panel: the
// strip of icons is the frame itself, and the light goes on from it behind the tabs with no edge between.

import { div } from "gpui-kit";
import { isDark, lookOf } from "./look.js";
import { FRAME, ROUND } from "./folded.js";
import { COVERS } from "./light-colors.js";
import { floats, insideOf, withinWindow } from "./sidebar.js";
import { sidebarGrip } from "./sidebar-grip.js";
import { apart } from "./gaps.js";
import { at as part, box, down, solid } from "./shapes.js";
import { meets, onPixel, windowLight } from "./window-light.js";
import { windowTall } from "./motion.js";

export { FRAME, ROUND, floats, insideOf };
export const onFrame = (narrow) => narrow && apart();

// `y` is where the block starts in the window.
export function sidePanel(t, { y, width, narrow }, el) {
  const panel = div()
    .relative()
    .size_full()
    .when(width >= withinWindow(Infinity), (e) => e.max_w(width))
    .overflow_hidden()
    .child(windowLight(t, { y }));
  if (onFrame(narrow)) return panel.child(el).children([sidebarGrip(width, 0, false)].filter(Boolean));
  const free = floats(narrow),
    edge = free ? FRAME : 0,
    over = edge, // Level with the page beside it, whose top row has the tabs as this one's has the page buttons (tc-side/top.js).
    high = windowTall() - over - edge,
    wide = insideOf(width, narrow),
    whole = free ? box(0, 0, wide, high, ROUND) : box(0, 0, wide, high, 0),
    // In dark it ends inside its line, which is see-through, so that's as red as the light is right there. In light the line needs the panel under it:
    // over the frame a dark one is darker than both sides, and a white one is lost at rest.
    inside = free && isDark(t) ? box(1, 1, wide - 2, high - 2, ROUND - 1) : whole,
    slice = (from, to, it, fill, ring = 0) =>
      div()
        .absolute()
        .top(onPixel(over + from) - onPixel(y))
        .left(edge)
        .w(wide)
        .h(onPixel(over + to) - onPixel(over + from))
        .overflow_hidden()
        .child(
          div()
            .absolute()
            .top(over - onPixel(over + from))
            .left(0)
            .w(wide)
            .h(high)
            .child(solid(it, fill, ring)),
        );
  // The light is as far down the window with gaps as without, so it's covered from the window's top on, and the panel begins partway into that.
  const ends = COVERS.map(([at, some]) => [at && meets(edge + at) - over, some]),
    [[, least], [next, more]] = ends,
    begins = free ? least + ((more - least) * -(edge - over)) / (next - (edge - over)) : least;
  const steps = [[0, begins], ...ends.slice(1), [high, 1]].filter(([from]) => from <= high);
  return (
    panel
      .children(
        steps.slice(1).map(([to, more], i) => {
          const [from, some] = steps[i];
          return slice(from, to, inside, down(part(t.chrome, some), part(t.chrome, more), from / high, to / high));
        }),
      )
      .child(
        div()
          .size_full()
          .when(free, (e) => e.px(FRAME))
          .child(el),
      )
      // Over what's in it, where a list's fade would cut it.
      .when(free, (e) => e.child(slice(0, high, whole, lookOf(t).panelLine, 1)))
      .children([sidebarGrip(width, Math.max(0, over - y), free)].filter(Boolean))
  );
}
