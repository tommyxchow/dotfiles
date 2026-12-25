// The five buttons that open Home, Agents, Docs, Activity and Analytics, and where in the sidebar they stand. This is the only place
// they are: the row over a page says which one it is, and has no way to the others. Open, the sidebar has them at the start
// of its top row (tc-side/top.js). There they share all the room up to search, with their names where those fit, Analytics' last, and as
// wide icon buttons where they don't. Only the page you're on is filled, and with none open, like on an agent's tab, none is. With
// more than one up, that's the one you used last, and the others have a line around them. A right click puts one on any side.
// Folded they're a column under it, with search over them, and beside macOS's own buttons in a very narrow sidebar a line under it
// (tc-docs/pages-row.js). What's new or waits on one is a number after its name, or a dot on its icon (`waitsOn`).

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { focused, layout, run } from "herdr";
import { PLACES, pressPage } from "./docs-open.js";
import { BETWEEN, FRAME, GLYPH, pageCell } from "./folded.js";
import { count } from "./format.js";
import { apart } from "./gaps.js";
import { BESIDE, BREAK, CAP_IN, GAP, NAME_IN, TALL, buttonTall, navButton, navFace, navStop } from "./nav-button.js";
import { ICON, RAIL_W, ROW, TEXT, lookOf } from "./look.js";
import { isStill, lit } from "./motion.js";
import { menuTall, openMenu } from "./open-menu.js";
import { PAGES, shownPage, shownPages } from "./pages.js";
import { SEARCH } from "./search.js";
import { searchTip } from "./shortcut.js";
import { DEFAULT_SIDEBAR_WIDTH, SIDEBAR, expanded, findNode, foldedTall, insideOf, rowStart } from "./sidebar.js";
import { SLIDES, hush } from "./quiet.js";
import { tellKept, toldKept } from "./tell.js";
import { tipOn } from "./tip.js";
import { saysOf } from "./tip-face.js";

export const EDGE = 8;
// Search and the fold button, right beside each other after the pages, and what's between them and the last page. The pages are
// closer than that, so they read as one set with two tools after it.
export const ENDS = 2;
export { BREAK, TALL, buttonTall };
// All seven give way together in the narrowest sidebar, down to this. On Windows that's enough but for the
// narrowest it can be dragged to, where the pages have a line under the row.
const LEAST_BUTTON = 22;
// What the row takes besides its seven buttons and what's between the pages. With gaps the pages lie in a box with round ends that floats in the
// window's frame, and search and the fold button in one beside it, as the tabs do in theirs (nav-button.js).
const besides = () => rowStart() + (apart() ? 4 * CAP_IN + FRAME + GAP : BREAK + EDGE);
const needs = (button) => (PAGES.length + ENDS) * button + (PAGES.length - 1) * GAP + besides();
export { rowStart };
// How wide search and the fold button are: the most that leaves each page as much. Even, or its icon would be half a pixel off.
export function buttonPx(width) {
  let button = ROW;
  while (button > LEAST_BUTTON && needs(button) > width) button -= 2;
  return button;
}

export const sidebarWidth = () => findNode(layout(), SIDEBAR.id)?.size?.px ?? DEFAULT_SIDEBAR_WIDTH;
// `inside` is how wide what's in the sidebar is.
export function pagesPlace(width = sidebarWidth(), inside = insideOf(width)) {
  if (!expanded(width)) return "column";
  return needs(LEAST_BUTTON) <= inside ? "top" : "line";
}

// How many docs are unread, which only tc-docs can tell.
export const UNREAD = "tc.docs.unread";
// How many sessions need you, as the Agents page and the sidebar's list count them, and whether Activity has news since you last looked, which only tc-side can tell.
export const STUCK = "tc.agents.stuck",
  NEWS = "tc.activity.news";
export const PAGE_COUNTS = [UNREAD, STUCK, NEWS];
const say = (key, value) => (toldKept(key) ?? 0) !== value && tellKept(key, value);
export const sayUnread = (many) => say(UNREAD, many),
  sayStuck = (many) => say(STUCK, many),
  sayNews = (any) => say(NEWS, any ? 1 : 0);

// One rule for all of them: a number says how many things there are new or wait for you, in the color they have there, and goes once they're
// dealt with. So nothing says how many docs there are, or how many agents work. Activity only gets the dot, since nobody goes through
// that one by one. Home has none, though the most waits there: the Inbox has that number, right under these buttons whether the sidebar is
// open or folded.
const waitsOn = (t, page) => {
  const [key, words, dot, says] =
    {
      docs: [UNREAD, t?.unread_words, t?.unread, (many) => count(many, "unread doc")],
      agents: [STUCK, t?.needs_count, t?.needs, (many) => `${many} ${many === 1 ? "needs" : "need"} you`],
      activity: [NEWS, null, t?.unread, () => "New since you last looked"],
    }[page.id] ?? [];
  const many = (key && toldKept(key)) || 0;
  return many ? { many: words === null ? 0 : many, color: words, dot, says: says(many) } : { many: 0 };
};
const manyOn = (page) => waitsOn(null, page).many;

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
// each has more or less of it. `blank` is that at its left, in 24ths of its box: where its leftmost line starts. `em` is how
// wide its name draws at Medium, which lines.test.mjs checks, since the table in lines.js runs up to 2px over and that shows
// here.
export const DRAWN = {
  home: { blank: 2, em: 2.773 },
  agents: { blank: 2, em: 3.337 },
  docs: { blank: 2.8, em: 2.404 },
  activity: { blank: 1.2, em: 3.526 },
  analytics: { blank: 1.2, em: 4.301 },
};
// A tabular digit at Medium, and what a last letter or digit leaves blank after it.
export const DIGIT_EM = 0.618,
  AFTER = 0.5;
const blankPx = (page) => (DRAWN[page.id].blank / 24) * ICON;
const digits = (many) => (many > 0 ? String(many).length : 0);
const heldPx = (page, many) =>
  ICON - blankPx(page) + BESIDE + DRAWN[page.id].em * TEXT - AFTER + (many ? BESIDE + many * DIGIT_EM * TEXT : 0);
// The digits each keeps room for, so no button gets wider or narrower as a number comes or goes. A longer one makes its own.
const ROOM_FOR = { docs: 2, agents: 1 };
// Which of them have their name, the most first, and the least beside one. Analytics is the one you go to least often, and with its name too they
// need a sidebar wider than Herdr lets it be with Pane gaps on. So there it's an icon, and the four beside it keep their words in every sidebar
// that had them before there was a fifth, which takes the smaller room. With less, five roomy icons look better than tight names. It's asked for with two digits on Docs and none on
// Agents however many there are, so no number ever turns names into icons.
const NAMED = [
    { names: PAGES.map(() => true), pad: 7 },
    { names: PAGES.map(({ id }) => id !== "analytics"), pad: 4 },
  ],
  NONE = PAGES.map(() => false);

// Each page's button in a row of `room`: how wide it is, where its icon starts and whether it has its name. With names each has what it holds in
// its middle, and they all have the same room left and right of the most they keep room for. Without they're all as wide.
function spots(room, mayName = true) {
  const free = room - (PAGES.length - 1) * GAP,
    all = (names, many) => PAGES.map((page, i) => (names[i] ? heldPx(page, many(page)) : ICON));
  const kept = (page) => ROOM_FOR[page.id] ?? 0,
    has = (page) => digits(manyOn(page)),
    fit = ({ names, pad }) =>
      all(names, (page) => (page.id === "docs" ? kept(page) : 0)).reduce((sum, px) => sum + px + 2 * pad, 0) <= free,
    names = (mayName && NAMED.find(fit)?.names) || NONE,
    held = all(names, has),
    most = all(names, (page) => Math.max(kept(page), has(page)));
  return {
    named: names !== NONE,
    all: shares(most, free).map((width, i) => ({
      width,
      named: names[i],
      icon: names[i] ? Math.round((width - held[i]) / 2 - blankPx(PAGES[i])) : Math.floor((width - ICON) / 2),
    })),
  };
}

// What a page's button is called, with what waits there.
const wholeName = (page) => {
  const { says } = waitsOn(null, page);
  return says ? `${page.name}, ${says[0].toLowerCase()}${says.slice(1)}` : page.name;
};

const pageStop = (t, page, el, look = {}) =>
  navStop(t, `page-${page.id}`, el, { label: wholeName(page), press: () => pressPage(page.id), ...look });

// Where a page can go, at the pointer.
const openPlaces = (page, at) =>
  openMenu(at, { width: 210, height: menuTall(Object.keys(PLACES).length + 2) }, { tab: "page", target: page.id });

// One page's button. `width` is how wide it is, `icon` where its icon starts, and `fades` what its name is drawn with while it
// shows or is on its way out. `inRow` is for one in a row, `makesRoom` says the row is sharing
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
    cell = 0, // How tall one in the column is.
    makesRoom = false,
    moves = (el) => el,
    ...look
  } = {},
) {
  const tall = inRow ? rowTall(width) : cell,
    id = `page-${page.id}`,
    here = page.id === shownPage(),
    up = here || shownPages().includes(page.id),
    { many, color, dot, says } = waitsOn(t, page),
    whole = wholeName(page);
  return navButton(t, id, {
    width,
    tall,
    on: here,
    up,
    moves,
    down: (button, e) => button === "right" && openPlaces(page, e.position),
    ...look,
  })
    .on_click((_e, cx) => {
      pressPage(page.id);
      cx.notify();
    })
    .map(tipOn(t, id, !named ? whole : (says ?? null)))
    .accessibility_label(whole)
    .child(
      navFace(t, id, {
        icon: page.icon,
        name: page.name,
        left: icon,
        glyph,
        tall,
        named,
        fades,
        count: many,
        color,
        dot,
        makesRoom,
        moves,
      }),
    );
}

// A name has faded before its icon slides far, and comes once the icon is there, so none is read over the next button.
const NAME_OUT = { duration: 80, easing: "ease-out" };

// The column under the folded top row, search first as it's over everything there is, and the line under a very narrow one.
const searchCell = (t, cell) =>
  lit(t, "rail-search", h_flex())
    .h(cell)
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
// A cell of the strip, like every other in it. The strip is the window's frame itself, so what fills one in a box wouldn't show there.
const cellLook = (t) => ({ round: lookOf(t).corner, fill: lookOf(t).page });
export const pageColumn = (t, cell = pageCell(foldedTall())) => [
  searchCell(t, cell),
  ...PAGES.map((page) =>
    div()
      .relative()
      .mt(BETWEEN)
      .flex_none()
      .child(pageStop(t, page, div().absolute().inset_0(), { round: cellLook(t).round }))
      .child(pageButton(t, page, { width: RAIL_W, glyph: GLYPH, cell, ...cellLook(t) })),
  ),
];
export const pageLine = (t, width = insideOf(sidebarWidth())) =>
  pagesAt(t, spots(width - 2 * EDGE - (apart() ? 0 : 1), false).all, { fill: lookOf(t).page });

// The page each view drew last, and in which tab.
const drew = new WeakMap();
// A page comes in where another was, so what can wait does until it's there. Going to another tab, the lists say which you're on.
function waitsFor(motion) {
  if (!motion) return;
  const was = drew.get(motion),
    now = { page: shownPage(), tab: focused()?.tab };
  drew.set(motion, now);
  if (was?.page && now.page && was.page !== now.page && was.tab === now.tab && !isStill()) hush(SLIDES);
}
// One too narrow for a pill is a circle, in the middle of the row.
const rowTall = (width) => (apart() ? Math.min(buttonTall(), 2 * Math.floor(width / 2)) : buttonTall()),
  rowTop = (width) => (buttonTall() - rowTall(width)) / 2;
// The five in a row, each at its own place.
function pagesAt(t, all, { slides = null, named = false, fades = null, ...look } = /** @type {any} */ ({})) {
  waitsFor(t.motion);
  const moves = isStill() ? undefined : (el, side) => el.transition(side, slides ?? { duration: 1 });
  const lefts = all.map((_, i) => all.slice(0, i).reduce((sum, { width }) => sum + width + GAP, 0)),
    moved = (el, ...sides) => (moves ? sides.reduce(moves, el) : el);
  return div()
    .relative()
    .flex_1()
    .min_w(0)
    .h(buttonTall())
    .children(
      all.map((spot, i) =>
        moved(
          pageStop(
            t,
            PAGES[i],
            div().absolute().top(rowTop(spot.width)).left(lefts[i]).w(spot.width).h(rowTall(spot.width)),
          ),
          "left",
          "width",
        ),
      ),
    )
    .children(
      all.map((spot, i) =>
        moved(
          pageButton(t, PAGES[i], {
            ...spot,
            fades: spot.named === named ? fades : null,
            inRow: true,
            makesRoom: Boolean(slides),
            moves,
            ...look,
          })
            .absolute()
            .top(rowTop(spot.width))
            .left(lefts[i]),
          "left",
        ),
      ),
    );
}
// The top row's, each at its own place. They follow a drag of the sidebar at once. They slide where the names come or
// go, since each icon goes to or from the middle of its button, and where a number comes, goes or gets a digit, since what's in its button is
// in the middle with it.
export function pageRow(t, width) {
  const { named, all } = spots(width - ENDS * buttonPx(width) - besides());
  const put =
      t.motion?.aside?.("page-names", named, "top", (el, up) =>
        el.opacity(up ? 1 : 0).transition("opacity", named ? NAME_IN : NAME_OUT),
      ) ?? (named ? (el) => el : null),
    slides = t.motion?.asideMoves?.("page-names", PAGES.map((page) => digits(manyOn(page))).join());
  // With less motion the icons are in the middle at once, so a name on its way out would lie over the next button.
  const fades = isStill() && !named ? null : put;
  return pagesAt(t, all, { slides, named, fades });
}
