// The four buttons that open Home, Agents, Docs and Activity, and where in the sidebar they stand. This is the only place
// they are: the row over a page says which one it is, and has no way to the others. Open, the sidebar has them at the start
// of its top row (tc-side/top.js), with their names where all four fit. As it gets narrower the names fade and the icons
// stay about where they were, then draw together as evenly as before, so nothing on the row jumps at any width.
// Folded they're a column under it, and beside macOS's own buttons in a very narrow sidebar a line under it
// (tc-docs/pages-row.js). Docs says how many are unread, by a dot on its icon and by the number after its name. The ones
// that need you have the Inbox.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, setShared, shared } from "herdr";
import { pressPage } from "./docs-open.js";
import { figures, figuresPx } from "./figures.js";
import { count } from "./format.js";
import { textEm } from "./lines.js";
import { ICON, RAIL_W, ROW, TEXT } from "./look.js";
import { LIT, UNLIT, isStill, lit, more } from "./motion.js";
import { PAGES, shownPage } from "./pages.js";
import { DEFAULT_SIDEBAR_WIDTH, SIDEBAR, expanded, findNode, lightsRoom } from "./sidebar.js";
import { tipOn } from "./tip.js";

export const EDGE = 8;
// Around an icon in its button, and so before Home's, whose button starts this much before the line its icon is on.
const PAD = (ROW - ICON) / 2;
// Search and the fold button, right beside each other after the four, and what's between them and the last page at the least.
export const ENDS = 2, BREAK = 4;
// All six give way together in the narrowest sidebar, down to this. On Windows that's enough at every width it has, so the
// four never leave the row.
const LEAST_BUTTON = 22;
// Home's icon stays on its line as its button gets narrower, so the button starts this much later at the most.
const inset = (button) => (ROW - button) / 2;
const needs = (button) => (PAGES.length + ENDS) * button + BREAK + inset(button);
// Where the row starts, so that Home's icon is on the line the headings under it start at, or after macOS's own buttons.
export const rowStart = () => lightsRoom() || EDGE + 1;
// How wide each of the six is: the most that fits. Even, or its icon would be half a pixel off.
export function buttonPx(width) {
  let button = ROW;
  while (button > LEAST_BUTTON && rowStart() + needs(button) + EDGE > width) button -= 2;
  return button;
}

export const sidebarWidth = () => findNode(layout(), SIDEBAR.id)?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
export function pagesPlace(width = sidebarWidth()) {
  if (!expanded(width)) return "column";
  return rowStart() + needs(LEAST_BUTTON) + EDGE <= width ? "top" : "line";
}

// How many docs are unread, which only tc-docs can tell.
const UNREAD = "tc.docs.unread";
const unreadNow = () => shared(UNREAD) ?? 0;
export function sayUnread(many) { if ((shared(UNREAD) ?? 0) !== many) setShared(UNREAD, many); }

// How far each icon is from the one before it, where they have no names. The room is shared out evenly, with a third more
// between the last one and search, which isn't one more page. Whole pixels, so no two gaps differ.
const APART = PAGES.length - 1 + 4 / 3;
function iconStep(width, button) {
  const search = width - EDGE - ENDS * button, start = rowStart() + inset(button);
  return Math.max(button, Math.floor((search - start) / APART));
}
// On a line of their own the last one is under the fold button.
const lineStep = (width) => Math.floor((width - EDGE - ROW - (EDGE + 1)) / (PAGES.length - 1));

// With their names they're as far apart as there's room for, all by the same. Their padding is there too, so it's
// 14 more from one name to the next icon.
const BESIDE = 5, LEAST_GAP = 1, MOST_GAP = 6;
const numberPx = (unread) => (unread > 0 ? BESIDE + figuresPx(unread, TEXT) : 0);
const namePx = ({ name }) => 2 * PAD + ICON + BESIDE + Math.ceil(textEm(name) * TEXT);
// The gap between two in `room`, or null where the four don't fit. There's always room for a number of two digits, so
// reading a doc never turns names into icons.
export function namedGap(room) {
  const gap = Math.floor((room - PAGES.reduce((sum, page) => sum + namePx(page), 0) - Math.max(numberPx(99), numberPx(unreadNow()))) / (PAGES.length - 1));
  return gap < LEAST_GAP ? null : Math.min(gap, MOST_GAP);
}

// One page's button. `button` is how wide it is as an icon, `name` how wide with its name, or null, and `fades` what its name
// is drawn with while it shows or is on its way out.
function pageButton(t, page, { button = ROW, name = null, fades = null } = {}) {
  const id = `page-${page.id}`, here = page.id === shownPage(), unread = page.id === "docs" ? unreadNow() : 0, says = count(unread, "unread doc"), whole = unread ? `${page.name}, ${says}` : page.name;
  return lit(t, id, h_flex(), here ? more(t) : {}).relative().h(ROW).w(name ?? button).pl((button - ICON) / 2).flex_none().items_center().cursor_pointer()
    // The fill draws in to the icon as the name goes. Only that changes how wide one is.
    .when(!isStill(), (e) => e.transition("width", name ? LIT : UNLIT))
    .text_size(TEXT).font_medium().text_color(here ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground)).when(here, (e) => e.bg(t.selected))
    // A press on one isn't the start of a drag of the window.
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { pressPage(page.id); cx.notify(); })
    .map(tipOn(t, id, name === null ? whole : unread ? says : null)).accessibility_label(whole)
    .child(svg(page.icon).size(ICON).flex_none())
    .when(Boolean(fades), (e) => e.child(fades(h_flex().id(`${id}-name`)).absolute().top(0).bottom(0).left(PAD + ICON + BESIDE).gap(BESIDE).items_center().whitespace_nowrap()
      .child(page.name).when(unread > 0, (e) => e.child(div().flex_none().text_color(t.unread_words).child(figures(unread, TEXT))))))
    .when(unread > 0, (e) => e.child(div().id(`${id}-dot`).absolute().top(5).left(button / 2 + 5).size(6).rounded(3).bg(t.unread).opacity(name ? 0 : 1).transition("opacity", LIT)));
}

// The column under the folded top row, and the line under a very narrow one.
export const pageColumn = (t) => PAGES.map((page) => pageButton(t, page, { button: RAIL_W }));
export function pageLine(t, width = sidebarWidth()) {
  const step = lineStep(width);
  return PAGES.map((page, i) => pageButton(t, page).ml(i ? step - ROW : 0));
}
// The top row's, each at its own place, so one whose fill is on its way in or out moves none of the others.
export function pageRow(t, width) {
  const button = buttonPx(width), gap = namedGap(width - rowStart() - EDGE - ENDS * ROW - BREAK), step = iconStep(width, button);
  const fades = t.motion?.aside?.("page-names", gap !== null, "top") ?? (gap === null ? null : (el) => el);
  let left = 0;
  const all = PAGES.map((page, i) => {
    const name = gap === null ? null : namePx(page) + numberPx(page.id === "docs" ? unreadNow() : 0), at = name ? left : inset(button) + i * step;
    left += (name ?? 0) + gap;
    return pageButton(t, page, { button, name, fades }).absolute().top(0).left(at);
  });
  return div().relative().flex_1().min_w(0).h(ROW).children(all);
}
