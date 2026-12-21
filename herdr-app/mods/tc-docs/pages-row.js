// The sidebar's line of buttons, one for each page, right under its search box (shared/pages.js has them). They share
// the width evenly. Where the words don't fit only the page on screen keeps its own, and folded the same four stand in
// a column. Docs says how many docs are unread, since the ones that need you have the Inbox. The page has the same four
// in its bar, so you can go from one to the next without looking away from it, or with the sidebar hidden.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { layout, run } from "herdr";
import { pressPage } from "./shared/docs-open.js";
import { textPx } from "./shared/lines.js";
import { ICON, RAIL_W, ROW, TEXT, lookOf } from "./shared/look.js";
import { NO_FILL, lights } from "./shared/motion.js";
import { PAGES, shownPage } from "./shared/pages.js";
import { figures } from "./shared/figures.js";
import { count } from "./shared/format.js";
import { findNode } from "./shared/sidebar.js";
import { tipOn } from "./shared/tip.js";

const EDGE = 8, GAP = 4, INSIDE = 6, PAD = 8;
// 2 over the line and 6 under it, near the 11 over the search box and what a section under it leaves.
const TOP = 2, UNDER = 6;
// Folded, a cell is as tall as the rest of the folded sidebar's (tc-side/parts.js).
const CELL_H = 36;
const OPEN_PX = TOP + ROW + UNDER, FOLDED_PX = TOP + PAGES.length * CELL_H + UNDER;
const ID = "pages";

// The part is as tall as what's in it, open or folded. Herdr keeps the height, so it's asked for only when it's off.
export function fitPages(narrow) {
  const px = narrow ? FOLDED_PX : OPEN_PX, now = findNode(layout(), ID)?.size?.px;
  if (now !== undefined && now !== px) run("layout.resize", { id: ID, px });
}

// How wide a button with this in it is.
const wideOf = ({ name }, note) => 2 * PAD + ICON + INSIDE + textPx(name, TEXT) + (note ? INSIDE + textPx(note, TEXT) : 0);

// The page's own, for its bar: { on, words, press, doc }. `words` is whether there's room for all four. With a doc open the
// fill is its tab's, and Docs goes back to the list.
export function pageSwitch(t, { on, words, doc, press }) {
  return h_flex().id("page-switch").flex_none().gap(2).children(PAGES.map((page) => {
    const here = page.id === on, back = here && doc, lit = here && !doc, says = words || here;
    return h_flex().id(`to-${page.id}`).relative().h(ROW).flex_none().items_center().justify_center().gap(INSIDE).rounded(lookOf(t).corner).text_size(TEXT).font_medium().accessibility_label(back ? "All docs" : page.name)
      .when(says, (e) => e.px(PAD + 1)).when(!says, (e) => e.w(ROW)).map(lights(t, `to-${page.id}`, { color: lit ? NO_FILL : t.hover })).when(lit, (e) => e.bg(t.selected)).when(!lit, (e) => e.cursor_pointer())
      .text_color(here ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground)).map(tipOn(t, `to-${page.id}`, back ? "All docs" : says ? null : page.name))
      .on_click((_e, cx) => { press(page.id, cx); cx.notify(); }).child(svg(page.icon).size(ICON).flex_none()).when(says, (e) => e.child(div().flex_none().child(page.name)));
  }));
}

export function pagesRow(t, { width, narrow, unread }) {
  const on = shownPage(), note = unread ? String(unread) : "", noteOf = (page) => (page.id === "docs" ? note : ""), { corner } = lookOf(t);
  const each = Math.floor((width - 2 * EDGE - (PAGES.length - 1) * GAP) / PAGES.length), roomy = PAGES.every((page) => wideOf(page, noteOf(page)) <= each);
  const button = (page) => {
    const lit = page.id === on, words = !narrow && (roomy || lit), says = noteOf(page) ? count(unread, "unread doc") : null;
    const icon = svg(page.icon).size(ICON).flex_none(), dot = says && !words;
    return h_flex().id(`page-${page.id}`).relative().h(narrow ? CELL_H : ROW).items_center().justify_center().gap(INSIDE).rounded(corner).cursor_pointer().text_size(TEXT).font_medium()
      .map(lights(t, `page-${page.id}`, { color: lit ? NO_FILL : t.hover })).when(lit, (e) => e.bg(t.selected)).text_color(lit ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground))
      .when(narrow, (e) => e.w(RAIL_W).flex_none()).when(!narrow && (roomy || !lit), (e) => e.flex_1().min_w(0)).when(!narrow && !roomy && lit, (e) => e.flex_none().px(PAD + 2))
      .accessibility_label(says ? `${page.name}, ${says}` : page.name)
      .map(tipOn(t, `page-${page.id}`, [!words && page.name, says].filter(Boolean).join(", ")))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { pressPage(page.id); cx.notify(); })
      .child(icon).when(words, (e) => e.child(div().flex_none().child(page.name)))
      .when(words && Boolean(note) && page.id === "docs", (e) => e.child(div().id("page-docs-unread").flex_none().text_color(t.accent).child(figures(note, TEXT))))
      .when(Boolean(dot), (e) => e.child(div().id("page-docs-dot").absolute().top(narrow ? 9 : 5).left(narrow ? RAIL_W / 2 + 5 : "50%").when(!narrow, (d) => d.ml(5)).size(6).rounded(3).bg(t.accent)));
  };
  return (narrow ? v_flex().items_center() : h_flex().items_start().px(EDGE).gap(GAP)).id("pages").size_full().pt(TOP).children(PAGES.map(button));
}
