// The sidebar's top row: the four pages (shared/page-buttons.js), search, which opens our search (tc-search), and the button
// that folds the sidebar. The pages fill the row up to search, which is an icon beside that button at every width, so those
// two never move or change as the sidebar is dragged. What's left to move the window by is the strip over them, and the room
// kept beside the tabs (tc-tabs). On macOS the window's own buttons are on the row too, at its left, so it starts after them.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { EDGE, ENDS, TALL, buttonPx, pageRow, pagesPlace, rowStart } from "./shared/page-buttons.js";
import { lightsRoom, sidebarMode, toggleSidebar } from "./sidebar.js";
import { iconButton } from "./shared/buttons.js";
import { ROW } from "./shared/look.js";
import { HERDRS, SEARCH } from "./shared/search.js";
import { shortcutFor } from "./shared/shortcut.js";

// Until the installer has pointed the shortcut at our search it opens Herdr's list, and is still the one to show.
const shortcut = () => shortcutFor(SEARCH.name, SEARCH.args.name) || shortcutFor(HERDRS.name);
// A press on a button isn't the start of a drag of the window.
const pressed = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export function topRow(t, { narrow, width }) {
  const lights = lightsRoom();
  // Folded, they take the whole row, so the button that unfolds it is at the foot of the agents (main.js). Left before the
  // button is made, or its highlight would think it was still drawn, and be lit when the sidebar opens.
  if (narrow && lights) return h_flex().size_full();
  const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Collapse sidebar";
  const toggle = pressed(iconButton("sheet-sidebar-toggle", "mods/workspace-chrome/sidebar.svg", true, t, () => toggleSidebar(), label));
  if (narrow) return h_flex().size_full().justify_center().pt(11).items_center().child(toggle);
  const keys = shortcut(), find = () => pressed(iconButton("sheet-search", "mods/tc-docs/search.svg", true, t, () => run(SEARCH.name, SEARCH.args), keys ? `Search or run (${keys})` : "Search or run"));
  const top = pagesPlace(width) === "top", button = top ? buttonPx(width) : ROW;
  // Zoomed far out beside macOS's buttons there's no room for both, and search would slide under them.
  const ends = top || width - rowStart() - EDGE >= ENDS * ROW ? [find(), toggle] : [toggle];
  // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
  return h_flex().size_full().pt(11).pl(rowStart()).pr(EDGE).items_center().child(top ? pageRow(t, width) : div().flex_1()).children(ends.map((el) => el.w(button).h(TALL)));
}
