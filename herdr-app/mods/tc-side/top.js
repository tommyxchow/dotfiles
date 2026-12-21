// The sidebar's top row: the search box, which opens Herdr's list of commands, and the button that folds the
// sidebar. On macOS the window's own buttons are on the row too, at its left, so the box starts after them.

import { h_flex } from "gpui-base";
import { run } from "herdr";
import { lightsRoom, sidebarMode, toggleSidebar } from "./sidebar.js";
import { iconButton } from "./shared/buttons.js";
import { fieldButton } from "./shared/field.js";
import { textPx } from "./shared/lines.js";
import { ROW, TEXT } from "./shared/look.js";
import { shortcutFor } from "./shared/shortcut.js";

const EDGE = 8, GAP = 4;
const WORDS = "Search or run", search = () => run("app.palette");
// The least box with room for the shortcut after the words, and for the words after the icon (field.js: 8 at each end, the icon and a gap of 7).
const HINT_FROM = 162, WORDS_FROM = 37 + textPx(WORDS, TEXT);
// A press on a button isn't the start of a drag of the window.
const pressed = (el) => el.on_mouse_down("left", (_e, cx) => cx.stop_propagation());

export function topRow(t, { narrow, width }) {
  const label = narrow ? "Expand sidebar" : sidebarMode() === "hide" ? "Hide sidebar" : "Fold sidebar";
  const toggle = pressed(iconButton("sheet-sidebar-toggle", "mods/workspace-chrome/sidebar.svg", true, t, () => toggleSidebar(), label));
  const lights = lightsRoom();
  // Folded, they take the whole row, so the button that unfolds it is at the foot of the agents (main.js).
  if (narrow) return lights ? h_flex().size_full() : h_flex().size_full().justify_center().pt(11).items_center().child(toggle);
  const left = lights || EDGE, room = width - left - EDGE - GAP - ROW;
  // Beside them a narrow sidebar has no room for the words, so the box is a button like the one next to it.
  const box = lights && room < WORDS_FROM ? pressed(iconButton("sheet-search", "mods/tc-docs/search.svg", true, t, search, WORDS))
    : fieldButton(t, "sheet-search", WORDS, search, room >= HINT_FROM ? shortcutFor("app.palette") : "").flex_1();
  // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
  return h_flex().size_full().pt(11).pl(left).pr(EDGE).gap(GAP).items_center().justify_end().child(box).child(toggle);
}
