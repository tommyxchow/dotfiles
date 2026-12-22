// The four buttons that open Home, Agents, Docs and Activity, and where in the sidebar they stand. This is the only place
// they are: the row over a page says which one it is, and has no way to the others. Open, the sidebar has them at the start
// of its top row (tc-side/top.js), with their names where all four fit and as icons before the search box where they don't.
// Folded they're a column under it, and in a sidebar too narrow for the icons and search a line under it
// (tc-docs/pages-row.js). Docs says how many are unread, by a dot on its icon and by the number after its name. The ones
// that need you have the Inbox.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, setShared, shared } from "herdr";
import { toggleButton } from "./buttons.js";
import { pressPage } from "./docs-open.js";
import { figures, figuresPx } from "./figures.js";
import { count } from "./format.js";
import { textEm } from "./lines.js";
import { ICON, RAIL_W, ROW, TEXT, lookOf } from "./look.js";
import { lit, more } from "./motion.js";
import { PAGES, shownPage } from "./pages.js";
import { DEFAULT_SIDEBAR_WIDTH, SIDEBAR, expanded, findNode, lightsRoom } from "./sidebar.js";
import { tipOn } from "./tip.js";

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
const unreadNow = () => shared(UNREAD) ?? 0;
export function sayUnread(many) { if ((shared(UNREAD) ?? 0) !== many) setShared(UNREAD, many); }

export function pageButtons(t) {
  const on = shownPage(), unread = unreadNow(), column = pagesPlace() === "column";
  return PAGES.map((page) => {
    const asks = page.id === "docs" && unread > 0, says = asks ? `${page.name}, ${count(unread, "unread doc")}` : page.name;
    return toggleButton(`page-${page.id}`, page.icon, page.id === on, says, t, (cx) => { pressPage(page.id); cx.notify(); })
      // A press on one isn't the start of a drag of the window.
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .when(column, (e) => e.w(RAIL_W))
      .when(asks, (e) => e.child(div().id("page-docs-dot").absolute().top(5).left((column ? RAIL_W : ROW) / 2 + 5).size(6).rounded(3).bg(t.unread)));
  });
}

// The same four with their names, as far apart as there's room for, all by the same. Their padding is there too, so it's
// 14 more from one name to the next icon.
export const NAMED_PAD = 7;
const BESIDE = 5, LEAST_GAP = 1, MOST_GAP = 6;
// The gap between two in `room`, or null where the four don't fit. There's always room for a number of two digits, so
// reading a doc never turns names into icons.
export function namedGap(room) {
  const names = PAGES.reduce((sum, { name }) => sum + 2 * NAMED_PAD + ICON + BESIDE + textEm(name) * TEXT, 0), number = BESIDE + Math.max(figuresPx(99, TEXT), figuresPx(unreadNow(), TEXT));
  const gap = Math.floor((room - names - number) / (PAGES.length - 1));
  return gap < LEAST_GAP ? null : Math.min(gap, MOST_GAP);
}

export function namedPages(t, gap) {
  const on = shownPage(), unread = unreadNow();
  return h_flex().flex_none().gap(gap).children(PAGES.map((page) => {
    const id = `page-${page.id}`, here = page.id === on, asks = page.id === "docs" && unread > 0, says = count(unread, "unread doc");
    return lit(t, id, h_flex(), here ? more(t) : {}).relative().h(ROW).px(NAMED_PAD).gap(BESIDE).flex_none().items_center().rounded(lookOf(t).corner).cursor_pointer()
      .text_size(TEXT).font_medium().text_color(here ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground)).when(here, (e) => e.bg(t.selected))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { pressPage(page.id); cx.notify(); })
      .when(asks, (e) => e.map(tipOn(t, id, says)).accessibility_label(`${page.name}, ${says}`))
      .child(svg(page.icon).size(ICON).flex_none()).child(page.name).when(asks, (e) => e.child(div().flex_none().text_color(t.unread_words).child(figures(unread, TEXT))));
  }));
}
