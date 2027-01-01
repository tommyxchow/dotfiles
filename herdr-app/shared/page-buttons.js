// The five buttons that open Home, Agents, Docs, Activity and Analytics, and where in the sidebar they stand. This is the only place
// they are: the row over a page says which one it is, and has no way to the others. Open, the sidebar has them at the start
// of its top row (tc-side/top.js). There they share all the room up to search, with their names where those fit, Analytics' last, and as
// wide icon buttons where they don't. Only the page you're on is filled, and with none open, like on an agent's tab, none is. With
// more than one up, that's the one you used last, and the others have a line around them. A right click puts one on any side.
// Folded they're a column under it, with search over them, and beside macOS's own buttons in a very narrow sidebar a line under it
// (tc-docs/sidebar-pages.js). A count follows the name, takes the icon's place in a tight row, or becomes a dot (`waitsOn`).

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layout, run } from "herdr";
import { focused } from "./one-read.js";
import { PLACES, pressPage } from "./open-page.js";
import { BETWEEN, GLYPH, PAGES_TOP, TOP_IN, pageCell } from "./folded.js";
import { count } from "./format.js";
import { apart } from "./gaps.js";
import { BESIDE, COUNTED, GAP, TALL, buttonTall, foldNames, navButton, navFace, navStop } from "./nav-button.js";
import { LINE, blankLeft, inkPx } from "./ink.js";
import { ICON, RAIL_W, ROW, TEXT, lookOf } from "./look.js";
import { isStill, lit } from "./motion.js";
import { menuTall, openMenu } from "./open-menu.js";
import { PAGES, shownPage, shownPages } from "./pages.js";
import { SEARCH } from "./search.js";
import { searchTip } from "./shortcut.js";
import { SIDEBAR, expanded, findNode, foldedTall, insideOf, rowStart, sidebarWidth, startOf } from "./sidebar.js";
import { listOf } from "./strip-list.js";
import { SLIDES, hush } from "./quiet.js";
import { tellKept, toldKept } from "./tell.js";
import { tipOn } from "./tip.js";
import { saysOf } from "./tip-face.js";

// After the fold button, whose icon ends on the line the rows under it end on.
export const EDGE = 8;
// Search and the fold button, right beside each other after the pages, and what's between them and the last page. The pages are
// closer than that, so they read as one set with two tools after it.
export const ENDS = 2;
const APART = 6;
export { TALL, buttonTall };
// All seven give way together in the narrowest sidebar, down to this. On Windows that's enough but for the
// narrowest it can be dragged to, where the pages have a line under the row.
const LEAST_BUTTON = 22;
// What the row takes besides its seven buttons and what's between the pages.
const besides = () => rowStart() + APART + GAP + EDGE;
const needs = (button) => (PAGES.length + ENDS) * button + (PAGES.length - 1) * GAP + besides();
export { rowStart };
// How wide search and the fold button are: the most that leaves each page as much. Even, or its icon would be half a pixel off.
export function buttonPx(width) {
  let button = ROW;
  while (button > LEAST_BUTTON && needs(button) > width) button -= 2;
  return button;
}

export { sidebarWidth };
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

// What a name's button holds, by what's drawn and not by its boxes, since an icon has some room of its own in its box and each has more or less of it
// (ink.js). This is how wide a name draws at Medium, in ems, which lines.test.mjs checks, since the table in lines.js runs up to 2px over and that
// shows here.
export const DRAWN = { home: 2.773, agents: 3.337, docs: 2.404, activity: 3.526, analytics: 4.301 };
// A tabular digit at Medium, and what a last letter or digit leaves blank after it.
export const DIGIT_EM = 0.618,
  AFTER = 0.5;
const digits = (many) => (many > 0 ? String(many).length : 0);
const heldPx = (page, beside, many) =>
  inkPx(page.icon) + beside + DRAWN[page.id] * TEXT - AFTER + (many ? COUNTED + many * DIGIT_EM * TEXT : 0);
// Keep room for two digits on either page, even when there is nothing to count.
// Before giving up a name, use the icon's place for the count. Analytics loses its name first. Then the names come closer to their icons,
// all but Home's where that one is over the sidebar's own words.
const CLOSER = 5,
  FOUR = PAGES.map(({ id }) => id !== "analytics"),
  NAMED = [
    { choice: PAGES.map(() => true), apart: BESIDE },
    { choice: FOUR, apart: BESIDE },
    { choice: FOUR, apart: CLOSER },
  ],
  NONE = PAGES.map(() => false);
// Home's icon is right over the icons of the rows under it, and its name over their words, so its button has this much before that icon, which is more than
// the others can have. An icon alone has as much after it.
const FIRST_IN = LINE - TOP_IN;

// Each page's button in a row of `room`: how wide it is, where its icon starts and whether it has its name. With names each has what it holds in
// its middle, and they all have the same room left and right of the most they keep room for. Without they're all as wide. `lined` is for a row that
// starts over the sidebar's own, whose first button has its icon on their line.
function spots(room, { mayName = true, lined = false } = {}) {
  const free = room - (PAGES.length - 1) * GAP,
    counts = PAGES.map(manyOn);
  let names = NONE,
    compact = false,
    beside = BESIDE,
    most = PAGES.map(() => ICON);
  const besideOf = (i, apart) => (lined && i === 0 ? BESIDE : apart);
  if (mayName) {
    choose: for (const { choice, apart } of NAMED)
      for (const tight of [false, true]) {
        const pad = tight ? 6 : 7;
        const widths = PAGES.map((page, i) => {
          // An icon alone needs a 24px target. In the tight row a number fills the icon's box up to its edges.
          if (!choice[i]) return 24 - 2 * pad;
          if (page.id !== "docs" && page.id !== "agents") return heldPx(page, besideOf(i, apart), 0);
          return tight
            ? heldPx(page, apart, 0) + ICON - inkPx(page.icon)
            : heldPx(page, apart, Math.max(2, digits(counts[i])));
        });
        if (widths.reduce((sum, px) => sum + px + 2 * pad, lined ? FIRST_IN - pad : 0) > free) continue;
        names = choice;
        compact = tight;
        beside = apart;
        most = widths;
        break choose;
      }
  }
  const named = names !== NONE,
    // An icon alone gives up some of what's after it before it gives up its place.
    alone = FIRST_IN + Math.round(inkPx(PAGES[0].icon)),
    first = named ? firstNamed(most, free) : Math.min(alone + FIRST_IN, Math.round(free / PAGES.length)),
    widths = lined && first >= alone + TOP_IN ? [first, ...shares(most.slice(1), free - first)] : null;
  return {
    named,
    all: (widths ?? shares(most, free)).map((width, i) => {
      const page = PAGES[i],
        leading = compact && counts[i] > 0 && counts[i] <= 99,
        blank = leading ? 0 : ICON - inkPx(page.icon),
        held =
          heldPx(page, besideOf(i, beside), compact ? 0 : digits(counts[i])) + (leading ? ICON - inkPx(page.icon) : 0);
      return {
        width,
        named: names[i],
        compact,
        beside: besideOf(i, beside),
        icon:
          i === 0 && widths
            ? FIRST_IN - blankLeft(page.icon)
            : names[i]
              ? Math.round((width - held) / 2 - blank)
              : Math.floor((width - ICON) / 2),
      };
    }),
  };
}
// How wide the first one is with its name: after it there's as much as before it, or as much of that as leaves the others `LEAST` on both their sides.
const LEAST = 5.8;
const firstNamed = (most, free) => {
  const spare = free - FIRST_IN - most.reduce((sum, px) => sum + px, 0),
    others = 2 * (PAGES.length - 1);
  return Math.round(FIRST_IN + most[0] + Math.max(spare / (others + 1), Math.min(FIRST_IN, spare - others * LEAST)));
};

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
    compact = false,
    beside = BESIDE,
    fades = null,
    inRow = false,
    cell = 0, // How tall one in the column is.
    fill = null,
    makesRoom = false,
    moves = (el) => el,
    counts = true, // Whether it says how many wait there. The folded sidebar's Inbox has those agents themselves.
    list = null, // What it opens beside the folded sidebar (strip-list.js), which has its name at the top and so stands in for its tooltip.
    ...look
  } = {},
) {
  const tall = inRow ? buttonTall() : cell,
    id = `page-${page.id}`,
    here = page.id === shownPage(),
    up = here || shownPages().includes(page.id),
    { many, color, dot, says } = counts ? waitsOn(t, page) : { many: 0 },
    whole = wholeName(page);
  return navButton(t, id, {
    width,
    tall,
    on: here,
    fill,
    up,
    moves,
    down: (button, e, cx) => {
      list?.cards.hide(cx);
      if (button === "right") openPlaces(page, e.position);
    },
    lit: list ? list.cards.lit(list.id) : null,
    ...look,
  })
    .on_click((_e, cx) => {
      pressPage(page.id);
      cx.notify();
    })
    .map(tipOn(t, id, list ? null : !named ? whole : (says ?? null)))
    .accessibility_label(whole)
    .child(
      navFace(t, id, {
        icon: page.icon,
        name: page.name,
        left: icon,
        glyph,
        tall,
        named,
        beside,
        fades,
        count: compact && many > 99 ? 0 : many,
        leading: compact && many > 0 && many <= 99,
        color,
        dot,
        on: here,
        fill,
        makesRoom,
        moves,
      }),
    );
}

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
  ...PAGES.map((page) => {
    const list = listOf(page.id),
      button = pageButton(t, page, {
        width: RAIL_W,
        glyph: GLYPH,
        cell,
        list,
        counts: page.id !== "agents",
        ...cellLook(t),
      });
    return div()
      .relative()
      .mt(BETWEEN)
      .flex_none()
      .child(pageStop(t, page, div().absolute().inset_0(), { round: cellLook(t).round }))
      .child(list ? list.cards.row(list.id, (el) => el.child(button)) : button);
  }),
];
// How far down the window a page's cell in that column starts, for the list it opens.
export const pageTop = (id, cell = pageCell(foldedTall())) =>
  startOf(findNode(layout(), SIDEBAR.id), "pages") +
  PAGES_TOP +
  (1 + PAGES.findIndex((page) => page.id === id)) * (cell + BETWEEN);
export const pageLine = (t, width = insideOf(sidebarWidth())) =>
  pagesAt(t, spots(width - 2 * EDGE - (apart() ? 0 : 1), { mayName: false }).all, { fill: lookOf(t).page });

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
          pageStop(t, PAGES[i], div().absolute().top(0).left(lefts[i]).w(spot.width).h(buttonTall())),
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
            .top(0)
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
  const { named, all } = spots(width - ENDS * buttonPx(width) - besides(), { lined: rowStart() === TOP_IN });
  const { fades, slides } = foldNames(t.motion, "page-names", named, PAGES.map((page) => digits(manyOn(page))).join());
  return pagesAt(t, all, { slides, named, fades });
}
