// The sidebar's top row: the search box, which opens our search (tc-search), and the button that folds the
// sidebar. On macOS the window's own buttons take the row's left side, so the box sits under it, over Spaces.

import { h_flex } from "gpui-base";
import { run, window } from "herdr";
import { sidebarMode, toggleSidebar } from "./sidebar.js";
import { iconButton } from "./shared/buttons.js";
import { fieldButton } from "./shared/field.js";
import { HERDRS, SEARCH } from "./shared/search.js";
import { shortcutFor } from "./shared/shortcut.js";

// The least width that has room for the shortcut after the words.
const HINT_FROM = 210;

// Until the installer has pointed the shortcut at our search it opens Herdr's list, and is still the one to show.
const hint = () => shortcutFor(SEARCH.name, SEARCH.args.name) || shortcutFor(HERDRS.name);
export function searchBox(t, width) {
  return fieldButton(t, "sheet-search", "Search or run", () => run(SEARCH.name, SEARCH.args), width >= HINT_FROM ? hint() : "").flex_1();
}

export function topRow(t, { narrow, mac, width }) {
  const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
  const toggle = iconButton("sheet-sidebar-toggle", "mods/workspace-chrome/sidebar.svg", true, t, () => toggleSidebar(), label).on_mouse_down("left", (_e, cx) => cx.stop_propagation());
  const lights = mac && !window()?.fullscreen;
  // The bottom expand button stays clear of the native title bar at any zoom.
  if (narrow) return lights && window()?.titlebar === "none" ? h_flex().size_full() : h_flex().size_full().justify_center().pt(11).items_center().child(toggle);
  // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
  const row = h_flex().size_full().pt(11).items_center();
  return lights ? row.pr(8).justify_end().child(toggle) : row.px(8).gap(4).child(searchBox(t, width)).child(toggle);
}
