// The sidebar's top row: the search box, which opens our search (tc-search), and the button that folds the
// sidebar. On macOS the window's own buttons are on the row too, at its left, so the box starts after them.

import { h_flex } from "gpui-base";
import { run } from "herdr";
import { lightsRoom, sidebarMode, toggleSidebar } from "./sidebar.js";
import { iconButton } from "./shared/buttons.js";
import { fieldButton } from "./shared/field.js";
import { textPx } from "./shared/lines.js";
import { ROW, TEXT } from "./shared/look.js";
import { HERDRS, SEARCH } from "./shared/search.js";
import { shortcutFor } from "./shared/shortcut.js";
import { tipOn } from "./shared/tip.js";

const EDGE = 8, GAP = 4;
const WORDS = "Search or run", search = () => run(SEARCH.name, SEARCH.args);
// Until the installer has pointed the shortcut at our search it opens Herdr's list, and is still the one to show.
const shortcut = () => shortcutFor(SEARCH.name, SEARCH.args.name) || shortcutFor(HERDRS.name);
// The least box with room for the shortcut after the words, and for the words after the icon (field.js: 8 at each end, the icon and a gap of 7).
const HINT_FROM = 162, WORDS_FROM = 37 + textPx(WORDS, TEXT);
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
  const left = lights || EDGE, room = width - left - EDGE - GAP - ROW;
  // Beside them a narrow sidebar has no room for the words, so the box is a button like the one next to it. Zoomed far
  // out there's no room for that either, and it would slide under them.
  // Where the shortcut doesn't fit, the tooltip has it.
  const keys = shortcut(), hint = room >= HINT_FROM ? keys : "", tip = keys ? `${WORDS} (${keys})` : WORDS;
  const box = lights && room < ROW ? null : lights && room < WORDS_FROM ? pressed(iconButton("sheet-search", "mods/tc-docs/search.svg", true, t, search, tip))
    : fieldButton(t, "sheet-search", WORDS, search, hint).flex_1().map(tipOn(t, "sheet-search", keys && !hint ? tip : ""));
  // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
  return h_flex().size_full().pt(11).pl(left).pr(EDGE).gap(GAP).items_center().justify_end().children([box, toggle].filter(Boolean));
}
