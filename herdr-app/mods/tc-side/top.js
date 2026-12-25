// The sidebar's top row: the four pages (shared/page-buttons.js), search, which opens our search (tc-search), and the button
// that folds the sidebar. The pages fill the row up to search, which is an icon beside that button at every width, so those
// two never move or change as the sidebar is dragged. What's left to move the window by is the strip over them, and the room
// kept beside the tabs (tc-tabs). On macOS the window's own buttons are on the row too, at its left, so it starts after them.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { apart } from "./shared/gaps.js";
import { EDGE, ENDS, buttonPx, buttonTall, pageRow, pagesPlace, rowStart } from "./shared/page-buttons.js";
import { lightsRoom, toggleSidebar } from "./sidebar.js";
import { iconButton } from "./shared/buttons.js";
import { ROW } from "./shared/look.js";
import { SEARCH } from "./shared/search.js";
import { keysFor, searchTip } from "./shared/shortcut.js";

// A press on a button isn't the start of a drag of the window.
const pressed = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export function topRow(t, { narrow, width }) {
  const lights = lightsRoom();
  // Folded, they take the whole row, so the button that unfolds it is at the foot of the agents (main.js). Left before the
  // button is made, or its highlight would think it was still drawn, and be lit when the sidebar opens.
  if (narrow && lights) return h_flex().size_full();
  const label = narrow ? "Expand sidebar" : "Collapse sidebar",
    // The row's middle, in its 45 or 44 (make-layout.mjs), meets the tab labels' (46 - 35/2), one line across the top.
    // With gaps the tabs lie higher, in a box in the frame. macOS's buttons stay where they are, so there it's their middle.
    down = !apart() ? 13 : lights ? 4 : 1;
  const toggle = pressed(
    iconButton("sheet-sidebar-toggle", "mods/tc-docs/sidebar.svg", true, t, () => toggleSidebar(), {
      title: label,
      keys: keysFor("layout.toggle", "sidebar"),
    }),
  );
  if (narrow) return h_flex().size_full().justify_center().pt(down).items_center().child(toggle);
  const find = () =>
    pressed(
      iconButton("sheet-search", "mods/tc-docs/search.svg", true, t, () => run(SEARCH.name, SEARCH.args), searchTip()),
    );
  const top = pagesPlace() === "top",
    button = top ? buttonPx(width) : ROW;
  // Zoomed far out beside macOS's buttons there's no room for both, and search would slide under them.
  const ends = top || width - rowStart() - EDGE >= ENDS * ROW ? [find(), toggle] : [toggle];
  return h_flex()
    .size_full()
    .pt(down)
    .pl(rowStart())
    .pr(EDGE)
    .items_center()
    .child(top ? pageRow(t, width) : div().flex_1())
    .children(ends.map((el) => el.w(button).h(buttonTall())));
}
