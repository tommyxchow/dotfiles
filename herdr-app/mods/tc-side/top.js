// The sidebar's top row: the search box, which opens Herdr's list of commands, and the button that folds the
// sidebar. On macOS the window's own buttons take the row's left side, so the box sits under it, over Spaces.

import { h_flex } from "gpui-base";
import { keys, run, window } from "herdr";
import { formatShortcut } from "./menus.js";
import { sidebarMode, toggleSidebar } from "./sidebar.js";
import { iconButton } from "./shared/buttons.js";
import { fieldButton } from "./shared/field.js";

// The least width that has room for the shortcut after the words.
const HINT_FROM = 210;

export function searchBox(t, width) {
  const hint = formatShortcut(keys().find((k) => k.section === "global" && k.action === "app.palette")?.keys, window()?.platform === "macos");
  return fieldButton(t, "sheet-search", "Search or run", () => run("app.palette"), width >= HINT_FROM ? hint : "").flex_1();
}

export function topRow(t, tips, { narrow, mac, width }) {
  const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
  const button = iconButton("sheet-sidebar-toggle", "mods/workspace-chrome/sidebar.svg", true, t, () => toggleSidebar())
    .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); tips.hide(cx); }).accessibility_label(label);
  // The fold button is at the open sidebar's right edge, where a centered tooltip would run off the sidebar's side.
  const toggle = tips.tip("sheet-sidebar-toggle", t, button, label, narrow ? "top_left" : "top_right");
  const lights = mac && !window()?.fullscreen;
  // The bottom expand button stays clear of the native title bar at any zoom.
  if (narrow) return lights && window()?.titlebar === "none" ? h_flex().size_full() : h_flex().size_full().justify_center().pt(11).items_center().child(toggle);
  // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
  const row = h_flex().size_full().pt(11).items_center();
  return lights ? row.pr(8).justify_end().child(toggle) : row.px(8).gap(4).child(searchBox(t, width)).child(toggle);
}
