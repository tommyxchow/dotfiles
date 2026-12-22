// The four buttons that open Home, Agents, Docs and Activity, and where in the sidebar they stand. This is the only place
// they are: the row over a page says which one it is, and has no way to the others. Open, the sidebar has them at the start
// of its top row, before the search box (tc-side/top.js). Folded they're a column under it, and in a sidebar too narrow for
// both a line under it (tc-docs/pages-row.js). Docs has a dot while any doc is unread, and its tooltip says how many. The
// ones that need you have the Inbox.

import { div } from "gpui-kit";
import { layout, setShared, shared } from "herdr";
import { toggleButton } from "./buttons.js";
import { pressPage } from "./docs-open.js";
import { count } from "./format.js";
import { RAIL_W, ROW } from "./look.js";
import { PAGES, shownPage } from "./pages.js";
import { DEFAULT_SIDEBAR_WIDTH, SIDEBAR, expanded, findNode, lightsRoom } from "./sidebar.js";

export const EDGE = 8, PAGE_GAP = 2;
export const PAGES_PX = PAGES.length * ROW + (PAGES.length - 1) * PAGE_GAP;
// With as little beside them as there can be: search as an icon, 4 on, and the fold button. On a Mac all six just fit after
// the window's own buttons in a sidebar of 268, the width it starts at.
const LEAST = PAGES_PX + 4 + ROW + PAGE_GAP + ROW;
// Where the row starts, so that Home's icon is on the line the headings under it start at, or after macOS's own buttons.
export const rowStart = () => lightsRoom() || EDGE + 1;

export const sidebarWidth = () => findNode(layout(), SIDEBAR.id)?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
export function pagesPlace(width = sidebarWidth()) {
  if (!expanded(width)) return "column";
  return rowStart() + LEAST + EDGE <= width ? "top" : "line";
}

// How many docs are unread, which only tc-docs can tell.
const UNREAD = "tc.docs.unread";
export function sayUnread(many) { if ((shared(UNREAD) ?? 0) !== many) setShared(UNREAD, many); }

export function pageButtons(t) {
  const on = shownPage(), unread = shared(UNREAD) ?? 0, column = pagesPlace() === "column";
  return PAGES.map((page) => {
    const asks = page.id === "docs" && unread > 0, says = asks ? `${page.name}, ${count(unread, "unread doc")}` : page.name;
    return toggleButton(`page-${page.id}`, page.icon, page.id === on, says, t, (cx) => { pressPage(page.id); cx.notify(); })
      // A press on one isn't the start of a drag of the window.
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(column, (e) => e.w(RAIL_W))
      .when(asks, (e) => e.child(div().id("page-docs-dot").absolute().top(5).left((column ? RAIL_W : ROW) / 2 + 5).size(6).rounded(3).bg(t.unread)));
  });
}
