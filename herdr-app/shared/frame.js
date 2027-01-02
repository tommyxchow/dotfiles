// The sidebar as one raised panel in the window's frame, with the light behind it (window-light.js). It's four blocks of two mods, so each draws its
// own slice of the panel: the same box at its place in the window, of which the block shows its part.
//
// The panel lets some of the light through at its top and none from a third down, so words further down stand on a plain color. Folded, there's no panel: the
// strip of icons is the frame itself, and the light goes on from it behind the tabs with no edge between.

import { div } from "gpui-kit";
import { isDark, lookOf } from "./look.js";
import { FRAME, ROUND } from "./folded.js";
import { COVERS } from "./light-colors.js";
import { insideOf, withinWindow } from "./sidebar.js";
import { sidebarGrip } from "./sidebar-grip.js";
import { at as part, box, down, solid } from "./shapes.js";
import { meets, onPixel, windowLight } from "./window-light.js";
import { windowTall } from "./motion.js";

export { FRAME, ROUND, insideOf };

// `y` is where the block starts in the window.
export function sidePanel(t, { y, width, narrow }, el) {
  const panel = div()
    .relative()
    .size_full()
    .when(width >= withinWindow(Infinity), (e) => e.max_w(width))
    .overflow_hidden()
    .child(windowLight(t, { y }));
  if (narrow) return panel.child(el).children([sidebarGrip(width, 0, false)].filter(Boolean));
  const high = windowTall() - 2 * FRAME,
    wide = insideOf(width, narrow),
    whole = box(0, 0, wide, high, ROUND),
    // In dark it ends inside its line, which is see-through, so that's as red as the light is right there. In light the line needs the panel under it:
    // over the frame a dark one is darker than both sides, and a white one is lost at rest.
    inside = isDark(t) ? box(1, 1, wide - 2, high - 2, ROUND - 1) : whole,
    slice = (from, to, it, fill, ring = 0) =>
      div()
        .absolute()
        .top(onPixel(FRAME + from) - onPixel(y))
        .left(FRAME)
        .w(wide)
        .h(onPixel(FRAME + to) - onPixel(FRAME + from))
        .overflow_hidden()
        .child(
          div()
            .absolute()
            .top(FRAME - onPixel(FRAME + from))
            .left(0)
            .w(wide)
            .h(high)
            .child(solid(it, fill, ring)),
        );
  const steps = [...COVERS.map(([at, some]) => [at && meets(FRAME + at) - FRAME, some]), [high, 1]].filter(
    ([from]) => from <= high,
  );
  return (
    panel
      .children(
        steps.slice(1).map(([to, more], i) => {
          const [from, some] = steps[i];
          return slice(from, to, inside, down(part(t.chrome, some), part(t.chrome, more), from / high, to / high));
        }),
      )
      .child(div().size_full().px(FRAME).child(el))
      // Over what's in it, where a list's fade would cut it.
      .child(slice(0, high, whole, lookOf(t).panelLine, 1))
      .children([sidebarGrip(width, Math.max(0, FRAME - y), true)].filter(Boolean))
  );
}
