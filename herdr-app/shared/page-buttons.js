// The four buttons that open Home, Agents, Docs and Activity, and where in the sidebar they stand. This is the only place
// they are: the row over a page says which one it is, and has no way to the others. Open, the sidebar has them at the start
// of its top row (tc-side/top.js). There they share all the room up to search, with their names where all four fit, and as
// wide icon buttons where they don't. Only the page you're on is filled, and with none open, like on an agent's tab, none is. With
// more than one up, that's the one you used last, and the others have a line around them. A right click puts one on any side.
// Folded they're a column under it, with search over them, and beside macOS's own buttons in a very narrow sidebar a line under it
// (tc-docs/pages-row.js). Docs says how many are unread, by a dot on its icon and by the number after its name. The ones
// that need you have the Inbox.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { focused, layout, run, setShared, shared } from "herdr";
import { PLACES, pressPage } from "./docs-open.js";
import { figures } from "./figures.js";
import { BETWEEN, CELL, GLYPH } from "./folded.js";
import { count } from "./format.js";
import { ICON, RAIL_W, ROW, TEXT, lookOf } from "./look.js";
import { LIT, NEXT, NO_FILL, isStill, lit, more } from "./motion.js";
import { menuTall, openMenu } from "./open-menu.js";
import { PAGES, shownPage, shownPages } from "./pages.js";
import { SEARCH } from "./search.js";
import { searchTip } from "./shortcut.js";
import { DEFAULT_SIDEBAR_WIDTH, SIDEBAR, expanded, findNode, lightsRoom } from "./sidebar.js";
import { SLIDES, hush } from "./quiet.js";
import { tipOn } from "./tip.js";
import { saysOf } from "./tip-face.js";

export const EDGE = 8;
// Search and the fold button, right beside each other after the four, and what's between them and the last page. The four are
// closer than that, so they read as one set with two tools after it.
export const ENDS = 2,
  BREAK = 4;
const GAP = 2;
// How tall a button in a row is, search and the fold button too: a step over every other one, since these are pressed all
// day, and the row they're in has the room.
export const TALL = 32;
// All six give way together in the narrowest sidebar, down to this. On Windows that's enough at every width it has, so the
// four never leave the row.
const LEAST_BUTTON = 22;
const needs = (button) => (PAGES.length + ENDS) * button + (PAGES.length - 1) * GAP + BREAK;
// Where the row starts, so that Home's button is on the line the rows' under it start at, or after macOS's own buttons.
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
export function sayUnread(many) {
  if ((shared(UNREAD) ?? 0) !== many) setShared(UNREAD, many);
}

// `room` shared out in whole pixels: each is as wide as what it holds, and what's left is the same for all.
function shares(held, room) {
  const spare = (room - held.reduce((sum, px) => sum + px, 0)) / held.length;
  let end = 0,
    from = 0;
  return held.map((px) => {
    end += px + spare;
    const width = Math.round(end) - from;
    from += width;
    return width;
  });
}

// What a name's button holds, by what's drawn and not by its boxes, since an icon has some room of its own in its box and
// each has more or less of it. `blank` is that at its left, in the icon's own 24ths: where its leftmost line starts, less
// half of the line. `em` is how wide its name draws at Medium, which lines.test.mjs checks, since the table in lines.js
// runs up to 2px over and that shows here.
export const DRAWN = {
  home: { blank: 2, em: 2.773 },
  agents: { blank: 1, em: 3.337 },
  docs: { blank: 3, em: 2.404 },
  activity: { blank: 2, em: 3.526 },
};
// A tabular digit at Medium, and what a last letter or digit leaves blank after it.
export const DIGIT_EM = 0.618,
  AFTER = 0.5;
const BESIDE = 5;
const blankPx = (page) => (DRAWN[page.id].blank / 24) * ICON;
const digits = (unread) => (unread > 0 ? String(unread).length : 0);
const heldPx = (page, many) =>
  ICON -
  blankPx(page) +
  BESIDE +
  DRAWN[page.id].em * TEXT -
  AFTER +
  (page.id === "docs" && many ? BESIDE + many * DIGIT_EM * TEXT : 0);
// The least beside a name. With less, four roomy icons look better than four tight names. It's asked for a number of two
// digits however many are unread, so reading a doc never turns names into icons.
const PAD = 7;

// Each page's button in a row of `room`: how wide it is and where its icon starts. With names they all have the same room
// left and right of what they hold, and without they're all as wide.
function spots(room, mayName = true) {
  const free = room - (PAGES.length - 1) * GAP,
    all = (many) => PAGES.map((page) => heldPx(page, many));
  const named = mayName && all(2).reduce((sum, px) => sum + px + 2 * PAD, 0) <= free,
    held = named ? all(digits(unreadNow())) : PAGES.map(() => 0);
  return {
    named,
    all: shares(held, free).map((width, i) => ({
      width,
      icon: named ? Math.round((width - held[i]) / 2 - blankPx(PAGES[i])) : Math.floor((width - ICON) / 2),
    })),
  };
}

// What a page's button is called, with how many are unread for Docs.
const unreadOn = (page) => (page.id === "docs" ? unreadNow() : 0),
  unreadSays = (unread) => count(unread, "unread doc");
const wholeName = (page) => (unreadOn(page) ? `${page.name}, ${unreadSays(unreadOn(page))}` : page.name);

// Where Tab stops for one page, `el` in its button's place and size: a ring while it has the keyboard, and Enter or Space
// opens the page. It's drawn before the button, so a press gets to the button first and leaves the keyboard where it was.
const pageStop = (t, page, el) =>
  el
    .id(`page-${page.id}-stop`)
    .rounded(lookOf(t).corner)
    .border(2)
    .border_color(NO_FILL)
    .role("button")
    .accessibility_label(wholeName(page))
    .tab_index(0)
    .focus((s) => s.border_color(t.focus))
    .on_key_down((e, cx) => {
      if (e.is_held || (e.key !== "enter" && e.key !== "space")) return;
      cx.stop_propagation();
      pressPage(page.id);
      cx.notify();
    });

// Where a page can go, at the pointer.
const openPlaces = (page, at) =>
  openMenu(at, { width: 210, height: menuTall(Object.keys(PLACES).length + 2) }, { tab: "page", target: page.id });

// One page's button. `width` is how wide it is, `icon` where its icon starts, and `fades` what its name is drawn with while it
// shows or is on its way out. `inRow` is for one in a row, whose fill is the row's own, `makesRoom` says the row is sharing
// out its room again, and `moves` is how it gets from one width to the next. `glyph` is how large its icon is.
function pageButton(
  t,
  page,
  {
    width = ROW,
    glyph = ICON,
    icon = (width - glyph) / 2,
    named = false,
    fades = null,
    inRow = false,
    makesRoom = false,
    moves = (el) => el,
  } = {},
) {
  const tall = inRow ? TALL : CELL,
    id = `page-${page.id}`,
    here = page.id === shownPage(),
    up = here || shownPages().includes(page.id),
    unread = unreadOn(page),
    says = unreadSays(unread),
    whole = wholeName(page);
  return (
    lit(t, id, h_flex(), here ? more(t) : {})
      .relative()
      .h(tall)
      .w(width)
      .flex_none()
      .items_center()
      .cursor_pointer()
      .map((el) => moves(el, "width"))
      .text_size(TEXT)
      .font_medium()
      .text_color(up ? t.foreground : t.muted)
      .hover((s) => s.text_color(t.foreground))
      .when(here && !inRow, (e) => e.bg(lookOf(t).page))
      // Up in this tab too, but not the one you're in or used last.
      .when(up && !here, (e) =>
        e.child(
          // Its own, since a border on the button would push the icon in by its width.
          div().absolute().top(0).left(0).size_full().rounded(lookOf(t).corner).border(1).border_color(lookOf(t).line),
        ),
      )
      // A press on one isn't the start of a drag of the window, and none gets to the stop under it, which would take the keyboard.
      .map((el) =>
        ["left", "right", "middle"].reduce(
          (el, button) =>
            el.on_mouse_down(button, (e, cx) => {
              cx.stop_propagation();
              if (button === "right") openPlaces(page, e.position);
            }),
          el,
        ),
      )
      .on_click((_e, cx) => {
        pressPage(page.id);
        cx.notify();
      })
      .map(tipOn(t, id, !named ? whole : unread ? says : null))
      .accessibility_label(whole)
      .child(
        moves(div().id(`${id}-face`).absolute().top(0).left(icon).h(tall), "left")
          .flex()
          .items_center()
          .child(svg(page.icon).size(glyph).flex_none())
          .when(Boolean(fades), (e) =>
            e.child(
              fades(h_flex().id(`${id}-name`))
                .absolute()
                .top(0)
                .bottom(0)
                .left(ICON + BESIDE)
                .gap(BESIDE)
                .items_center()
                .whitespace_nowrap()
                .child(page.name)
                .when(unread > 0, (e) =>
                  e.child(
                    comes(t, div().id(`${id}-count`), makesRoom)
                      .flex_none()
                      .text_color(t.unread_words)
                      .child(figures(unread, TEXT)),
                  ),
                ),
            ),
          )
          .when(unread > 0, (e) =>
            e.child(
              div()
                .id(`${id}-dot`)
                .absolute()
                .top((tall - glyph) / 2 - 2)
                .left(glyph / 2 + 5)
                .size(6)
                .rounded(3)
                .bg(t.unread)
                .opacity(named ? 0 : 1)
                .transition("opacity", LIT),
            ),
          ),
      )
  );
}

// A name has faded before its icon slides far, and comes once the icon is there, so none is read over the next button.
const NAME_OUT = { duration: 80, easing: "ease-out" },
  NAME_IN = { duration: 100, delay: 120, easing: "ease-out" };
// So does the number, once Docs has made room for it. Where the row makes none, like in a sidebar just opened, it's there at once.
const comes = (t, el, room) => {
  const here = t.motion?.here?.("page-count") ?? true;
  return el.opacity(here || !room ? 1 : 0).transition("opacity", NAME_IN);
};

// The column under the folded top row, search first as it's over everything there is, and the line under a very narrow one.
const searchCell = (t) =>
  lit(t, "rail-search", h_flex())
    .h(CELL)
    .w(RAIL_W)
    .flex_none()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .text_color(t.muted)
    .hover((s) => s.text_color(t.foreground))
    .map(tipOn(t, "rail-search", searchTip()))
    .accessibility_label(saysOf(searchTip()))
    .on_click(() => run(SEARCH.name, SEARCH.args))
    .child(svg("mods/tc-docs/search.svg").size(GLYPH));
export const pageColumn = (t) => [
  searchCell(t),
  ...PAGES.map((page) =>
    div()
      .relative()
      .mt(BETWEEN)
      .flex_none()
      .child(pageStop(t, page, div().absolute().inset_0()))
      .child(pageButton(t, page, { width: RAIL_W, glyph: GLYPH })),
  ),
];
export const pageLine = (t, width = sidebarWidth()) => pagesAt(t, spots(width - 2 * EDGE - 1, false).all);

// Which page was filled last, for each view, so its fill fades out where it was once no page is open.
const filled = new WeakMap(),
  tabs = new WeakMap(); // And in which tab.
// The four in a row, each at its own place, over the one fill, which moves to the page you're on.
function pagesAt(t, all, { slides, named = false, fades } = {}) {
  const moves = isStill() ? undefined : (el, side) => el.transition(side, slides ?? { duration: 1 });
  const page = PAGES.findIndex(({ id }) => id === shownPage()),
    open = page >= 0,
    was = filled.get(t.motion),
    { motion } = t;
  // The press draws the whole window, page and all, and a slide that began in that frame would be half over once it shows. So
  // the fill goes two frames later, and what can wait does until it's there.
  const waits =
    open &&
    was !== undefined &&
    was !== page &&
    Boolean(motion?.cx) &&
    !isStill() &&
    motion.asides.get("page-here")?.on;
  // Going to another tab isn't only the fill's: the lists under it say which one you're on, and can't wait.
  const here = focused()?.tab,
    stays = tabs.get(motion) === here;
  if (motion) tabs.set(motion, here);
  if (waits) {
    if (stays) hush(SLIDES);
    motion.cx.timer.after(NEXT, (cx) => {
      if (PAGES[page].id !== shownPage()) return;
      filled.set(motion, page);
      cx.notify();
    });
  } else if (open && motion) filled.set(motion, page);
  const at = open && !waits ? page : (was ?? 0),
    shows = (!isStill() && t.motion?.aside?.("page-here", open, "top")) || (open ? (el) => el : null);
  const turns = t.motion?.asideMoves?.("page-here", at),
    steps = slides ?? turns,
    fill = (el, side) => (isStill() ? el : el.transition(side, steps ?? { duration: 1 }));
  const lefts = all.map((_, i) => all.slice(0, i).reduce((sum, { width }) => sum + width + GAP, 0)),
    moved = (el, ...sides) => (moves ? sides.reduce(moves, el) : el);
  return div()
    .relative()
    .flex_1()
    .min_w(0)
    .h(TALL)
    .when(Boolean(shows), (e) =>
      e.child(
        ["left", "width"].reduce(
          fill,
          shows(div().id("page-here"))
            .absolute()
            .top(0)
            .left(lefts[at])
            .w(all[at].width)
            .h(TALL)
            .rounded(lookOf(t).corner)
            .bg(lookOf(t).page),
        ),
      ),
    )
    .children(
      all.map((spot, i) =>
        moved(pageStop(t, PAGES[i], div().absolute().top(0).left(lefts[i]).w(spot.width).h(TALL)), "left", "width"),
      ),
    )
    .children(
      all.map((spot, i) =>
        moved(
          pageButton(t, PAGES[i], { ...spot, named, fades, inRow: true, makesRoom: Boolean(slides), moves })
            .absolute()
            .top(0)
            .left(lefts[i]),
          "left",
        ),
      ),
    );
}
// The top row's, each at its own place. They follow a drag of the sidebar at once. They slide where the names come or
// go, since each icon goes to or from the middle of its button, and where the number of unread docs comes, goes or gets a
// digit, since what it takes is shared among all four. The fill slides where you go to another page.
export function pageRow(t, width) {
  const { named, all } = spots(width - rowStart() - EDGE - ENDS * buttonPx(width) - BREAK);
  const put =
      t.motion?.aside?.("page-names", named, "top", (el, up) =>
        el.opacity(up ? 1 : 0).transition("opacity", named ? NAME_IN : NAME_OUT),
      ) ?? (named ? (el) => el : null),
    slides = t.motion?.asideMoves?.("page-names", digits(unreadNow()));
  // With less motion the icons are in the middle at once, so a name on its way out would lie over the next button.
  const fades = isStill() && !named ? null : put;
  return pagesAt(t, all, { slides, named, fades });
}
