// What Pane gaps, under Settings > Look, makes of the window. With gaps the panes are cards that stand apart, so nothing touches them:
// each of the sidebar's lines starts and ends where its words do. With none everything is joined: the lines run straight through, and one
// line is the top edge of the pane and the line over the Inbox. The heights and corners that go with it are in make-layout.mjs.

import { div } from "gpui-kit";
import { layoutOptions } from "herdr";

// Above 0 and not only `true`: until an install has written the layout with the switch, a size picked before is still there.
export const apart = () => Number(layoutOptions().pane_gaps) > 0;
// How far apart they are then.
export const GAP_PX = 8;

// Where the sidebar's words start and end, from its sides.
const WORDS = 16;
export const lineInset = () => (apart() ? WORDS : 0);

// A line of the sidebar's along the `side` of a part, "top" or "bottom", which takes 1px of its height as a border does.
export const sideLine = (t, side) => (el) =>
  el
    .relative()
    .map((e) => (side === "top" ? e.border_t(1) : e.border_b(1)))
    .border_color("#00000000")
    .child(sidebarLine(t)[side](-1));
export const sidebarLine = (t) => div().absolute().left(lineInset()).right(lineInset()).h(1).bg(t.border);
