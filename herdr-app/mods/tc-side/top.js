// The sidebar's top row: the four page buttons (shared/page-buttons.js), the search box, which opens our search (tc-search),
// and the button that folds the sidebar. On macOS the window's own buttons are on the row too, at its left, so it starts
// after them.

import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { run } from "herdr";
import { EDGE, PAGES_PX, PAGE_GAP, pageButtons, pagesPlace, rowStart } from "./shared/page-buttons.js";
import { lightsRoom, sidebarMode, toggleSidebar } from "./sidebar.js";
import { iconButton } from "./shared/buttons.js";
import { fieldButton } from "./shared/field.js";
import { textPx } from "./shared/lines.js";
import { ROW, TEXT } from "./shared/look.js";
import { HERDRS, SEARCH } from "./shared/search.js";
import { shortcutFor } from "./shared/shortcut.js";
import { tipOn } from "./shared/tip.js";

const GAP = 4;
const WORDS = "Search or run", FEWER = "Search", search = () => run(SEARCH.name, SEARCH.args);
// Until the installer has pointed the shortcut at our search it opens Herdr's list, and is still the one to show.
const shortcut = () => shortcutFor(SEARCH.name, SEARCH.args.name) || shortcutFor(HERDRS.name);
// The least box with room for the shortcut after the words, and for the words after the icon (field.js: 8 at each end, the icon and a gap of 7).
const HINT_FROM = 162, roomFor = (words) => 37 + textPx(words, TEXT);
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
  const pages = pagesPlace(width) === "top", left = pages ? rowStart() : lights || EDGE, room = width - left - EDGE - GAP - ROW - (pages ? PAGES_PX + 2 * GAP : 0);
  // With no room for its words the box is a button like the one next to it. Zoomed far out beside macOS's buttons there's no
  // room for that either, and it would slide under them.
  // Where the shortcut doesn't fit, the tooltip has it.
  const keys = shortcut(), hint = room >= HINT_FROM ? keys : "", tip = keys ? `${WORDS} (${keys})` : WORDS, words = [WORDS, FEWER].find((one) => room >= roomFor(one));
  const box = words ? fieldButton(t, "sheet-search", words, search, hint).flex_1().map(tipOn(t, "sheet-search", hint || (words === WORDS && !keys) ? "" : tip))
    : pages || room >= ROW ? pressed(iconButton("sheet-search", "mods/tc-docs/search.svg", true, t, search, tip)) : null;
  // pt(11): the row's middle meets the tab labels' (46 - 35/2), one line across the top.
  return h_flex().size_full().pt(11).pl(left).pr(EDGE).items_center()
    .when(pages, (e) => e.child(h_flex().flex_none().gap(PAGE_GAP).mr(words ? 2 * GAP : GAP).children(pageButtons(t))))
    .when(!words, (e) => e.child(div().flex_1()))
    .children([box, toggle.ml(words ? GAP : PAGE_GAP)].filter(Boolean));
}
