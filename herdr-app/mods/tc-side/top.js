// The sidebar's top row: the four pages (shared/page-buttons.js), search, which opens our search (tc-search), and the button
// that folds the sidebar. The pages fill the row up to search, which is an icon beside that button at every width, so those
// two never move or change as the sidebar is dragged. What's left to move the window by is the strip over them, and the room
// kept beside the tabs (tc-tabs). On macOS the window's own buttons are on the row too, at its left, so it starts after them.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { apart } from "./shared/gaps.js";
import { EDGE, ENDS, buttonPx, buttonTall, pageRow, pagesPlace, rowStart } from "./shared/page-buttons.js";
import { CAP, CAP_IN, GAP, capsule, navCorner } from "./shared/nav-button.js";
import { brightLine } from "./shared/window-light.js";
import { FRAME } from "./shared/frame.js";
import { lightsRoom, toggleSidebar } from "./sidebar.js";
import { iconButton } from "./shared/buttons.js";
import { ROW } from "./shared/look.js";
import { SEARCH } from "./shared/search.js";
import { keysFor, searchTip } from "./shared/shortcut.js";

// A press on a button isn't the start of a drag of the window.
const pressed = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

// With gaps the pages lie in a box that floats in the window's frame and the two tools in one of their own, level with the tabs' (tc-tabs), so all
// there is to press along the window's top is one row, and the sidebar's panel starts under it, level with the panes.
function floating(t, width, pages, tools, button) {
  const from = width - (2 * CAP_IN + tools.length * button + (tools.length - 1) * GAP),
    boxes = [pages && [rowStart(), from - FRAME, [pages]], [from, width, tools]].filter(Boolean);
  return div()
    .relative()
    .size_full()
    .children(
      boxes.map(([left, right, els]) =>
        div()
          .absolute()
          .top(FRAME)
          .left(left)
          .w(right - left)
          .h(CAP)
          .child(capsule(t, 0, null))
          .child(h_flex().relative().size_full().px(CAP_IN).items_center().gap(GAP).children(els)),
      ),
    )
    .children(
      boxes.flatMap(
        ([left, right]) =>
          brightLine(t, {
            from: FRAME + left,
            to: FRAME + right,
            x: FRAME,
            y: FRAME,
            ground: t.canvas,
            round: CAP / 2,
          }) ?? [],
      ),
    );
}

export function topRow(t, { narrow, width }) {
  const lights = lightsRoom();
  // Folded, they take the whole row, so the button that unfolds it is at the foot of the agents (main.js). Left before the
  // button is made, or its highlight would think it was still drawn, and be lit when the sidebar opens.
  if (narrow && lights) return h_flex().size_full();
  const label = narrow ? "Expand sidebar" : "Collapse sidebar",
    // The row's middle meets the tab labels' (46 - 36/2), one line across the top.
    // With gaps it's the button of the folded strip alone, level with the tabs' box in the frame.
    down = apart() ? 1 : 12;
  const toggle = pressed(
    iconButton(
      "sheet-sidebar-toggle",
      "mods/tc-docs/sidebar.svg",
      true,
      t,
      () => toggleSidebar(),
      {
        title: label,
        keys: keysFor("layout.toggle", "sidebar"),
      },
      narrow ? undefined : navCorner(t),
    ),
  );
  if (narrow) return h_flex().size_full().justify_center().pt(down).items_center().child(toggle);
  const find = () =>
    pressed(
      iconButton(
        "sheet-search",
        "mods/tc-docs/search.svg",
        true,
        t,
        () => run(SEARCH.name, SEARCH.args),
        searchTip(),
        navCorner(t),
      ),
    );
  const top = pagesPlace() === "top",
    button = top ? buttonPx(width) : ROW;
  // Zoomed far out beside macOS's buttons there's no room for both, and search would slide under them.
  const least = ENDS * ROW + (apart() ? 2 * CAP_IN + GAP : EDGE),
    ends = top || width - rowStart() >= least ? [find(), toggle] : [toggle];
  const buttons = ends.map((el) => el.w(button).h(apart() ? button : buttonTall()));
  if (apart()) return floating(t, width, top && pageRow(t, width), buttons, button);
  return h_flex()
    .size_full()
    .pt(down)
    .pl(rowStart())
    .pr(EDGE)
    .items_center()
    .child(top ? pageRow(t, width) : div().flex_1())
    .children(buttons);
}
