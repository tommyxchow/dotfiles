// The four buttons that open Home, Agents, Docs and Activity, and where in the sidebar they stand. This is the only place
// they are: the row over a page says which one it is, and has no way to the others. Open, the sidebar has them at the start
// of its top row (tc-side/top.js). There they share all the room up to search, each filled, so the row is one full bar at
// every width: with their names where all four fit, and as wide icon buttons where they don't.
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
import { LIT, isStill, lit, more } from "./motion.js";
import { PAGES, shownPage } from "./pages.js";
import { DEFAULT_SIDEBAR_WIDTH, SIDEBAR, expanded, findNode, lightsRoom } from "./sidebar.js";
import { tipOn } from "./tip.js";

export const EDGE = 8;
// Search and the fold button, right beside each other after the four, and what's between them and the last page. The four are
// closer than that, so they read as one bar with two tools after it.
export const ENDS = 2, BREAK = 4;
const GAP = 2;
// How tall a button in a row is, search and the fold button too: a step over every other one, since these are pressed all
// day, and the row they're in has the room.
export const TALL = 32;
// All six give way together in the narrowest sidebar, down to this. On Windows that's enough at every width it has, so the
// four never leave the row.
const LEAST_BUTTON = 22;
const needs = (button) => (PAGES.length + ENDS) * button + (PAGES.length - 1) * GAP + BREAK;
// Where the row starts, so that Home's fill is on the line the rows' under it start at, or after macOS's own buttons.
export const rowStart = () => lightsRoom() || EDGE + 1;
// How wide search and the fold button are: the most that leaves each page as much. Even, or its icon would be half a pixel off.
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

// `room` shared out in whole pixels, all as wide, except one that needs more than that. As the room grows the others catch
// up with it, so nothing jumps on the way.
export function shares(least, room) {
  const wide = [...least], free = new Set(least.keys());
  let left = room, over;
  do {
    over = [...free].filter((i) => least[i] > left / free.size);
    for (const i of over) { free.delete(i); left -= least[i]; }
  } while (over.length && free.size);
  let spare = free.size ? left % free.size : 0;
  for (const i of free) wide[i] = Math.floor(left / free.size) + (spare-- > 0 ? 1 : 0);
  return wide;
}

// The least beside an icon with its name, and what's between the two. Names measure a little over what they draw.
const PAD = 5, BESIDE = 5;
const namedPx = ({ name }) => ICON + BESIDE + Math.ceil(textEm(name) * TEXT);
// There's always room for a number of two digits, so reading a doc moves nothing and never turns names into icons.
const numberRoom = (page) => (page.id === "docs" ? BESIDE + Math.max(figuresPx(99, TEXT), figuresPx(unreadNow(), TEXT)) : 0);
const leastPx = (page) => 2 * PAD + namedPx(page) + numberRoom(page);

// Each page's button in a row of `room`: how wide it is and where its icon starts. With names, those are in the middle with
// it. The number's room counts half, so Docs looks about centered with one and without.
function spots(room, mayName = true) {
  const free = room - (PAGES.length - 1) * GAP, least = PAGES.map(leastPx), named = mayName && least.reduce((sum, px) => sum + px, 0) <= free;
  const at = (page, width) => { const number = numberRoom(page), words = namedPx(page); return Math.min(Math.floor((width - words - number / 2) / 2), width - PAD - words - number); };
  return { named, all: shares(named ? least : PAGES.map(() => 0), free).map((width, i) => ({ width, icon: named ? at(PAGES[i], width) : Math.floor((width - ICON) / 2) })) };
}

// One page's button. `width` is how wide it is, `icon` where its icon starts, and `fades` what its name is drawn with while it
// shows or is on its way out. `filled` is for one in a row, and `moves` is how it gets from one width to the next.
function pageButton(t, page, { width = ROW, icon = (width - ICON) / 2, named = false, fades = null, filled = false, moves = (el) => el } = {}) {
  const tall = filled ? TALL : ROW, id = `page-${page.id}`, here = page.id === shownPage(), unread = page.id === "docs" ? unreadNow() : 0, says = count(unread, "unread doc"), whole = unread ? `${page.name}, ${says}` : page.name;
  return lit(t, id, h_flex(), here || filled ? more(t) : {}).relative().h(tall).w(width).flex_none().items_center().cursor_pointer().map((el) => moves(el, "width"))
    .text_size(TEXT).font_medium().text_color(here ? t.foreground : t.muted).hover((s) => s.text_color(t.foreground)).when(here || filled, (e) => e.bg(here ? t.selected : t.hover))
    // A press on one isn't the start of a drag of the window.
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click((_e, cx) => { pressPage(page.id); cx.notify(); })
    .map(tipOn(t, id, !named ? whole : unread ? says : null)).accessibility_label(whole)
    .child(moves(div().id(`${id}-face`).absolute().top(0).left(icon).h(tall), "left").flex().items_center().child(svg(page.icon).size(ICON).flex_none())
      .when(Boolean(fades), (e) => e.child(fades(h_flex().id(`${id}-name`)).absolute().top(0).bottom(0).left(ICON + BESIDE).gap(BESIDE).items_center().whitespace_nowrap()
        .child(page.name).when(unread > 0, (e) => e.child(div().flex_none().text_color(t.unread_words).child(figures(unread, TEXT))))))
      .when(unread > 0, (e) => e.child(div().id(`${id}-dot`).absolute().top((tall - ICON) / 2 - 2).left(ICON / 2 + 5).size(6).rounded(3).bg(t.unread).opacity(named ? 0 : 1).transition("opacity", LIT))));
}

// A name has faded before its icon slides far, and comes once the icon is there, so none is read over the next button.
const NAME_OUT = { duration: 80, easing: "ease-out" }, NAME_IN = { duration: 100, delay: 120, easing: "ease-out" };

// The column under the folded top row, and the line under a very narrow one.
export const pageColumn = (t) => PAGES.map((page) => pageButton(t, page, { width: RAIL_W }));
export const pageLine = (t, width = sidebarWidth()) => h_flex().gap(GAP).children(spots(width - 2 * EDGE - 1, false).all.map((spot, i) => pageButton(t, PAGES[i], { ...spot, filled: true })));
// The top row's, each at its own place. They follow a drag of the sidebar at once, and only where the names come or go do
// they slide, since each icon goes to or from the middle of its button.
export function pageRow(t, width) {
  const { named, all } = spots(width - rowStart() - EDGE - ENDS * buttonPx(width) - BREAK);
  const put = t.motion?.aside?.("page-names", named, "top", (el, up) => el.opacity(up ? 1 : 0).transition("opacity", named ? NAME_IN : NAME_OUT)) ?? (named ? (el) => el : null), slides = t.motion?.asideMoves?.("page-names");
  // With less motion the icons are in the middle at once, so a name on its way out would lie over the next button.
  const fades = isStill() && !named ? null : put;
  const moves = isStill() ? undefined : (el, side) => el.transition(side, slides ?? { duration: 1 });
  let left = 0;
  return div().relative().flex_1().min_w(0).h(TALL).children(all.map((spot, i) => {
    const at = left; left += spot.width + GAP;
    const el = pageButton(t, PAGES[i], { ...spot, named, fades, filled: true, moves }).absolute().top(0).left(at);
    return moves ? moves(el, "left") : el;
  }));
}
