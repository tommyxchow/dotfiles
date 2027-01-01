// The one row over Home, Agents, Docs and Activity: Back and Forward, the way Home, which page it is, the open docs, and a doc's tools.
// The page says what its row holds. Beside something else in its tab, tc-pane draws that in the header Herdr puts over each pane of
// a split, so there it's one row and not two. Alone in its tab there's no header, and the page has the row in itself (`PageRow`).
// A press runs the page's own command, as a key does.

import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { checking, run, settings, theme, window as app } from "herdr";
import { panes, spaces } from "./one-read.js";
import { iconButton, isTwice, shortButton, toggleButton } from "./buttons.js";
import { changeKey, onHeading } from "./changed.js";
import { NEW, ringedDot, unreadDot } from "./news-dot.js";
import { dragCursor } from "./drag-cursor.js";
import { PLACES, closeHalf, onHalf, usual, whyNot } from "./open-page.js";
import { TODAY } from "./docs-page.js";
import { fieldDoor } from "./field.js";
import { figures, figuresPx } from "./figures.js";
import { earlier, sizeAs } from "./carry-on.js";
import { agoShort, count } from "./format.js";
import { textPx } from "./lines.js";
import { landingSlot } from "./landing.js";
import { LINE, blankLeft } from "./ink.js";
import {
  ICON,
  LINE_TALL,
  PINS_APART,
  PIN_TILE,
  ROW,
  TEXT,
  dress,
  liftedTab,
  lookOf,
  nested,
  raised,
  seenOver,
  textStyle,
  typeSize,
} from "./look.js";
import { uiFont } from "./interface-font.js";
import { MENU_BUTTON_PX, Menu } from "./menu.js";
import { HELD, Motion, NEXT, NO_FILL, isStill, lit, swap } from "./motion.js";
import { BAR, PAGES, aloneShown, pageIn, pageOf, stillThere } from "./pages.js";
import { menuTall, openMenu } from "./open-menu.js";
import { laneSays } from "./lanes.js";
import { isMany, lanes, only, showOnly } from "./projects.js";
import { pinLetters, pinTile } from "./pin-tile.js";
import { SERIFS, facesOf } from "./serifs.js";
import { at } from "./shapes.js";
import { PRESSED_AT, SEARCH } from "./search.js";
import { findKey, isKept, searchTip } from "./shortcut.js";
import { TabAsks } from "./tab-asks.js";
import { SEAM, SmallPins, TILED } from "./small-pins.js";
import { TabAhead } from "./tab-ahead.js";
import { SLIDE, TabDrag } from "./tab-drag.js";
import { isCut, namePx, tabName } from "./tab-name.js";
import { CROSS_ROOM, besideCross, besideName } from "./tab-cross.js";
import { NARROW, TAB_MOST, TabStrip, inSteps } from "./tab-strip.js";
import { BAR_ROOM } from "./scroll-bar.js";
import { tipOn, tipRoom } from "./tip.js";
import { hear, tell, tellKept, toldKept } from "./tell.js";
import { rowMark, stateColor } from "./work-states.js";

const OWN = "mods/tc-docs";
export function sayBar(pane, bar) {
  const all = toldKept(BAR) ?? {};
  if (JSON.stringify(all[pane]) !== JSON.stringify(bar)) tellKept(BAR, { ...stillThere(all), [pane]: bar });
}
export const barIn = (pane) => toldKept(BAR)?.[pane] ?? { page: pageIn(pane) ?? "docs" };

const needing = (many) => count(many, "doc needs you", "docs need you");

// Under BARE the tabs go, since each would show under eight letters of a title.
const BARE = 420,
  TIGHT = 560;
// The search in Home's row: as wide as its words and its keys need, without the keys under KEYED, and its icon under TIGHT.
const FINDS = "Search requests, docs and agents",
  FINDS_WIDE = 356,
  KEYED = 800;
const GAP = 4; // Between two open docs.
// Before the first button and after the last, so what's drawn in each is on the page's line (ink.js), right under the first tab's picture and the
// window's ×.
const END = LINE - (ROW - ICON) / 2 - blankLeft("arrow-left.svg");
const TOOL = ROW + 2,
  APART = 6; // A tool with its gap, and what's clear between two groups of them.
// What's after a tab's name, and what it can have there, each with the gap before it: the mark of comments that haven't gone, the arrow of
// the only one that shows, and its pin, whose box reaches PIN_PAST into the end.
const SIDE = 10,
  BESIDE_NAME = 6,
  MARKED = BESIDE_NAME + ICON,
  PIN_PAST = 6,
  PINNED = BESIDE_NAME - 2 + 20 - PIN_PAST;
// Every doc's tab starts with its tile (pin-tile.js), with TILED clear around it. The pinned ones stand right after Today, and only the open one
// of those has its name too, so a pin takes the name away and nothing else. From one more than FEW and its count on, the rest are behind that
// count, which is as wide as one of them.
const FEW = 3,
  NAMED = TILED + PIN_TILE + BESIDE_NAME; // Where a name starts.
/** @type {Transition} */
const FILL_GOES = { duration: 200, easing: "ease-out" };
// Where a dot on a tile has its middle, in a tab that's `tall`.
/** @returns {[number, number]} */
const tileCorner = (tall = ROW) => [TILED + PIN_TILE - 1, tall / 2 - NEW];
// The docs that need you: one shape, with the count that lists them all and then Next, which in a very narrow row is only its arrow.
// PAST is the clear room after it where the × is beside it, since Next is pressed over and over.
const ARROWED = 480,
  PILE = 372,
  PAST = 12,
  DOT = 14;
// The page's name and the arrow of the menu of pages beside it, one shape as the docs that need you are.
// Each half has the same room on both its sides: 8 around the name, and 8 around the arrow's 14 in its 30.
const NAME_PAD = 8,
  TO_PAGES = 30,
  DOT_HIT = 10, // How wide the dot of a change is to press (changed.js).
  SAME_PRESS = 100; // Milliseconds.
const countPx = (many) => 20 + DOT + figuresPx(many, TEXT);
const nextPx = (width) => (width < ARROWED ? ROW : 20 + 6 + ICON + textPx("Next", TEXT));
const pilePx = (many, next, width, half) =>
  2 + APART + countPx(many) + (next ? 1 + nextPx(width) : 0) + (half ? PAST : 0);
const isLit = (doc) => Boolean(doc.asks || doc.news);
// What gives way in a narrow row, in this order, since the tabs already shrink before any of it: Forward, which a mouse has a button for,
// then the page's word, for its icon, and then the way Home, which the menu beside it has too. It goes by the most the page's other tools
// take, so going from a doc to the list and back moves nothing.
export function fitsIn(width, { page, word, tools = 0, tabs = false }) {
  const least = 2 * END + TOOL + 2 * NAME_PAD + ICON + 1 + TO_PAGES + 2 * APART + TOOL + tools,
    home = page === "home" ? 0 : TOOL,
    longer = Math.max(0, word - ICON),
    room = width - least;
  return {
    all: room >= 0,
    home: home > 0 && room >= home,
    word: room >= home + longer,
    forward: room >= home + longer + TOOL + (tabs ? NARROW : 0),
  };
}
// The button for the open docs that don't fit.
const morePx = (many, asks) => 18 + (asks ? DOT : 0) + textPx(`+${many}`, TEXT);
export const isZoomed = (tab) =>
  Boolean(
    spaces()
      .flatMap((s) => s.tabs)
      .find((one) => one.id === tab)?.zoomed,
  );
// The fonts a doc can be read in, as its menu lists them.
const FONTS = [{ value: "allo", label: "Sans" }, ...SERIFS];
// How far up each name goes to share its row's line with the check mark, since every font sits at its own height (measured on Windows at 1x).
const UP = { literata: 2 };
// Which presses hand the page the keyboard: not Find, whose box takes it, nor what a doc's menu keeps open for the next try.
export const keepsKeys = (command) => command !== "find" && command !== "wide" && !command.startsWith("font=");
// The page called Agents, since the sidebar has an Agents too.
const PAGE_PARTS = { agents: "agents-page" };
const ALL = "All",
  PROJECT = 160; // The most of a project's name the header has.
// How far the end of the button for a doc's sections is from the row's, so their list opens under it: the menu is after it.
const HALF = TOOL + APART; // The × of a half.
const PAGES_WIDE = 168, // The menu of pages,
  CLOSED_WIDE = 320; // and with the docs you closed under them: about 40 letters of a title, how much is left, and when it closed.
// Whether Next has its place: with other docs open, also over the only one that needs you, so going to another moves nothing.
const nextStays = ({ pile, docs }) => Boolean(pile?.next) || docs.length > 1;
export const pastContents = ({ pile, docs }, half, width, zoomed) =>
  END +
  (zoomed ? TOOL : 0) +
  TOOL +
  (pile ? pilePx(pile.rows.length, nextStays({ pile, docs }), width - (half ? HALF : 0), half) : 0) +
  (half ? HALF : 0);

// The row in a page that's alone in its tab, a view of its own, so the pointer on one of its buttons draws the row and not the page.
// `own` is the page, and its `me` the pane it's in, once it knows. Until then it's the only one it can be, or the row would come in a moment later.
export class PageRow extends View {
  init({ own }, cx) {
    this.own = own;
    this.bar = new PageBar(cx);
    if (!checking()) hear(this, cx, [BAR], (cx) => cx.notify());
  }
  render(cx) {
    return this.bar.motion.drawing(cx, () => {
      const t = dress(this.bar.motion.on(theme(), cx)),
        me = this.own.me ?? aloneShown(),
        pane = panes().find((one) => one.pane === me);
      return pane ? this.bar.draw(t, pane, barIn(me), cx) : div().size_full().bg(t.background);
    });
  }
}

// What it's drawn from that nobody tells it, for the page to have it drawn again only when that changes.
export const rowKey = (pane) =>
  JSON.stringify([
    panes().find((one) => one.pane === pane),
    theme(),
    settings().zoom,
    [usual(), whyNot(pane, "beside")],
    [lanes(), only()],
    PAGES.map(({ id }) => changeKey(PAGE_PARTS[id] ?? id)),
  ]);

// How long a tab stays gone with no word from the page that its doc closed.
const CLOSES_MS = 3000;

// For how many looks, 200ms apart, the pointer is off a pin before that has left it.
const PIN_SLIP = 1;
// A slide of tabs that hasn't begun by now has lost its timer.
const LATE_MS = 1000;

// How Forward comes and goes.
/** @type {Transition} */
const COMES = { duration: 120, easing: "ease-out" };

const VEIL = 0.12; // make-layout.mjs has the same.
/** @import { MenuRow } from "./menu.js" */
export class PageBar {
  constructor(cx, copyChange = undefined) {
    this.copyChange = copyChange;
    this.closing = new Map(); // The docs whose tab was just closed here, by key, as { at, on }: when, and whether it was the one up.
    this.motion = new Motion();
    this.watching = null; // The timer that looks after it.
    this.pages = new Menu("pages", cx);
    this.projects = new Menu("projects", cx);
    this.pageMenu = new Menu("page-menu", cx); // The ⋯.
    this.ofDoc = false; // Whether it was last drawn over a doc.
    this.list = new Menu("tab-list", cx);
    this.pile = new Menu("pile", cx);
    this.pinList = new Menu("pin-list", cx);
    this.strip = new TabStrip(cx);
    this.pins = new SmallPins(this.strip, FEW);
    this.asks = new TabAsks(cx);
    this.asks.back = () => this.press("keys");
    this.drag = new TabDrag(this.strip, {
      tall: ROW,
      over: true,
      apart: SEAM,
      all: () => this.stood,
      // Before which doc it is now, since the page can have one the row leaves out. That's one of its own group: one of the other can still
      // stand among them here (`arrange`), and is somewhere else in the page. No path has the // between the two.
      moves: (key, _place, order) => {
        const next = order.slice(order.indexOf(key) + 1).find((one) => this.pinned.has(one) === this.pinned.has(key));
        this.press(`place=${key}//${next ?? ""}`);
      },
      lifts: (cx) => this.asks.close(cx),
      // Herdr doesn't say the pointer left a tab that's drawn anew somewhere else. It says so again for the one it's on now.
      shuffled: (keys) => {
        for (const key of keys)
          for (const part of ["tab", "close", "pintab"]) this.motion.over.delete(`${part}-${key}`);
        this.asks.cards.reset();
        for (const part of ["tab-", "close-", "pintab-", "unsent-"]) this.motion.tips?.forget(part);
      },
      span: (key) => {
        const ids = this.drag.ids,
          at = this.spanOf(key).map((place) => ids.indexOf(this.stood[place]));
        if (!this.drag.isFixed(key)) return at;
        // Among the pinned ones, no further than the last that shows, and a small one not where it would go behind the count.
        const last = ids.findLastIndex((id, i) => i <= at[1] && this.drag.widths.get(id));
        return [at[0], this.mayTuck(key) ? Math.min(last, FEW - 1) : last];
      },
    });
    this.holds = false; // Whether each tab stays where it is for now.
    this.stood = []; // The tabs' order as last drawn, by their docs,
    this.pinned = new Set(); // which of them are pinned,
    this.regroups = false; // and whether the page has another by now.
    this.onButton = false; // Whether what's pressed is a tab's pin or ×, which don't pick it up.
    this.middle = null; // The tab the middle button went down on.
    this.pressedPin = null; // The pin just pressed, as { key, off, inside, movedAt }, until the pointer has been off it for a moment.
    this.lastPin = this.pinDown = null; // The one the last press was on, by its doc, and the one this press is on.
    this.ahead = new TabAhead();
    this.openedAt = null; // When the menu of pages opened, while it's open.
    this.width = 0;
    this.room = 0;
    this.before = earlier("page bar", this, 24); // One in every pane.
  }

  // As a click in the page does, it gives the page the keyboard. It names its page, since every one on screen hears it.
  press(command) {
    if (keepsKeys(command)) run("pane.focus", { pane: this.pane });
    // By Herdr's command and never by a `wake`, which would have the page do it with this panel's storage (`hear` in tell.js).
    run(`tc-docs.to=${this.pane} press=${command}`);
  }

  // `pane` is Herdr's, with the page in it, and `bar` what the page says.
  draw(t, { pane, tab, zoomed, focused = true }, bar, cx) {
    this.pane = pane;
    // As wide as the last copy had it, or an update folds its names to icons until it's laid out.
    if (!this.width) sizeAs(this, { width: this.before.findLast((bar) => bar.pane === pane)?.width });
    this.before = [];
    this.watching ??= cx.timer.every(200, (cx) => {
      this.settlePin(cx);
      this.drag.look(LATE_MS, cx);
      this.pins.look(cx);
      this.ahead.look();
      for (const one of [this.pages, this.projects, this.pageMenu, this.list, this.pile, this.pinList, this.asks])
        one.closeIfLeft(cx);
    });
    const page = pageOf(bar.page),
      { back, toList, forward, front = null, docs = [], tools: doc, pile } = bar,
      open = page.id === "docs" ? this.left(docs, bar.reading, cx) : [];
    // The × of a half takes its own room.
    const half = onHalf(tab),
      width = this.width - (half ? HALF : 0);
    const tool = (id, icon, tip, command, { on = false, off = false } = {}) =>
      on
        ? toggleButton(id, icon, on, tip, t, () => this.press(command))
        : iconButton(id, icon, !off, t, () => this.press(command), tip);
    const glyph = (name) => `${OWN}/${name}.svg`,
      // In a page so narrow that Next or the menu would run over its end, Today's tile goes first, and then how many need you: the list one
      // press back has both.
      piled = pile && doc ? pilePx(pile.rows.length, nextStays(bar), width, half) : 0,
      // Beside the × of a half, the row's end and the gap before it are the ×'s already (HALF).
      hasRoom = (tools) =>
        !doc || fitsIn(width, { page: page.id, word: 0, tools: tools - (half ? END + APART : 0) }).all,
      counts = hasRoom(piled) || !nextStays(bar),
      today = page.id === "docs" && hasRoom(TOOL + PINS_APART + piled) && bar.today,
      tabs = open.length > 0 && !(doc && width < BARE + (today ? TOOL : 0)),
      hasTabs = tabs || today;
    if (!tabs) {
      this.pins.none();
      this.asks.only([]);
      this.strip.gone();
    }
    // Which project the page shows. An open doc has no use for it, so with tabs in the row it's after them, or they'd start further right on the Docs page.
    const hasProjects = isMany() && !doc && page.id !== "analytics";
    // A menu that loses its button gets no new list to retire the previous keyboard handler.
    if (this.projects.open && !hasProjects) this.projects.setOpen(false, null);
    // What's in it is another list by then.
    if (this.pageMenu.open && this.ofDoc && !doc) this.pageMenu.setOpen(false, null);
    this.ofDoc = Boolean(doc);
    if (this.pile.open && !(pile && doc && counts)) this.pile.setOpen(false, null);
    if (!tabs) {
      if (this.list.open) this.list.setOpen(false, null);
      if (this.pinList.open) this.pinList.setOpen(false, null);
    }
    // The least room the tools take is that of every one some open doc has, so going from one to another moves no tab.
    const least =
      !tabs || width < TIGHT || open.length < 2
        ? 0
        : 2 * TOOL - 2 + (pile ? pilePx(pile.rows.length, nextStays(bar), width, half) : 0);
    const projectPx = isMany() ? Math.min(PROJECT, textPx(only() ?? ALL, TEXT)) + MENU_BUTTON_PX : 0,
      fits = fitsIn(width, {
        page: page.id,
        word: textPx(page.name, TEXT),
        tabs: hasTabs,
        tools:
          page.id === "docs"
            ? (today ? TOOL + PINS_APART : 0) + Math.max(projectPx, TOOL + pilePx(1, true, width, half))
            : page.id === "home"
              ? projectPx + TOOL
              : projectPx,
      });
    // First, since what stands before them goes up with them.
    this.rise = 0;
    this.high = ROW;
    const middle = tabs ? this.docs(t, open, cx) : div().flex_1();
    const start = [
        h_flex()
          .flex_none()
          .child(tool("back", glyph("arrow-left"), toList ? "Back to all docs" : "Back", "back", { off: !back }))
          .children(fits.forward ? [this.forward(t, forward)] : []),
        ...(fits.home
          ? [iconButton("go-home", pageOf("home").icon, true, t, () => this.press("page=home"), "Home")]
          : []),
        this.name(t, page, Boolean(doc), !fits.word, front, bar),
        // As far from a tab as the pinned ones are, and beside one of those like one of them.
        ...(today
          ? [
              this.todayTab(t, today)
                .h(this.high)
                .mt(this.rise)
                .when(!open[0]?.kept, (e) => e.mr(PINS_APART)),
            ]
          : []),
        ...(hasProjects && !hasTabs ? [this.project(t)] : []),
      ],
      ends = h_flex()
        .id("doc-tools")
        .flex_none()
        .gap(2)
        .ml(APART)
        .items_center()
        .justify_end()
        .min_w(least)
        .when(hasProjects && hasTabs, (e) => e.child(this.project(t)))
        // Not while the list is beside the text.
        .when(doc?.contents != null && !doc.beside, (e) =>
          e.child(tool("contents", glyph("list"), "On this page", "contents", { on: doc.contents })),
        )
        // Next has nothing after it that comes and goes, so it's under the pointer again on the next doc, whatever tools that one has.
        .when(Boolean(pile && doc), (e) => e.child(this.needing(t, pile, width, half, nextStays(bar), counts)))
        // Every page has this one, so it's in the corner on each and never moves from one to another.
        .child(this.more(t, doc, bar.groups));
    const row = h_flex()
      .flex_1()
      .min_w(0)
      // Keep the strip below the tabs inside the clip. A lifted tab needs room for its shadow too.
      .h_full()
      .when(!this.drag.isUp, (e) => e.overflow_hidden())
      .gap(2)
      .items_center();
    if (page.id === "home" && width >= TIGHT) {
      // Its two ends take the same room, so the search is in the middle of the page till one of them needs more.
      const end = () => h_flex().flex_1().gap(2).items_center();
      row.child(end().children(start)).child(this.finds(t, width)).child(end().justify_end().child(ends));
    } else
      row
        .children(start)
        .child(middle)
        // What Forward isn't using, so the tabs are as wide with it as without.
        .children(tabs && fits.forward ? [this.slides(div().id("forward-rest"), !this.isAhead).ml(-2)] : [])
        .children(page.id === "home" ? [this.finds(t, width)] : [])
        .child(ends);
    // An even line height, or the words sit a pixel above their icons.
    return (
      h_flex()
        .id("page-bar")
        .relative()
        .map(tipRoom(t, "page-bar", END, END))
        .size_full()
        .px(END)
        .gap(2)
        .items_center()
        .line_height(LINE_TALL)
        .bg(t.background)
        .on_hover((inside, cx) => {
          this.isIn = inside;
          cx.notify();
        })
        .on_size_change((size, cx) => {
          this.width = size.width / (settings().zoom ?? 1);
          cx.notify();
        })
        // Herdr fades a pane you aren't in by its layout's `veil`, and not the row over it.
        .child(row.when(!focused && !zoomed, (e) => e.opacity(1 - VEIL)))
        .when(Boolean(zoomed), (e) =>
          e.child(
            iconButton(
              "unzoom",
              "mods/tc-docs/minimize-2.svg",
              true,
              t,
              () => run("pane.zoom", { pane }),
              "Show all panes",
            ),
          ),
        )
        // At the end, where every × of a pane or a window is, and apart from the rest, so what runs over in a sliver never
        // takes it along. A page in its own tab has the tab's.
        .when(half, (e) =>
          e.child(
            div()
              .ml(APART)
              .flex_none()
              .child(iconButton("close-half", glyph("x"), true, t, () => closeHalf(pane), `Close ${page.name}`)),
          ),
        )
    );
  }

  // Home is where you look for what you asked, so the search over the whole window has a box here that says what it finds. It's a door to that
  // search and none of its own, so typing is the same wherever you started. The sidebar's stays an icon, where a box had no room (82d in docs/design-picks.md).
  finds(t, width) {
    const go = () => {
        if (this.findAt) tell(PRESSED_AT, { box: this.findAt, at: Date.now() });
        this.findAt = null; // The next can be from the keyboard.
        run(SEARCH.name, SEARCH.args);
      },
      tip = searchTip();
    if (width < TIGHT) return iconButton("home-search", `${OWN}/search.svg`, true, t, go, tip);
    const keyed = width >= KEYED;
    return fieldDoor(t, "home-search", FINDS, keyed ? tip.keys.join(" ") : "", go)
      .h(ROW - 4) // Its line is clear of the one over the row.
      .w(FINDS_WIDE)
      .flex_shrink(1)
      .on_mouse_down("left", ({ bounds }) => {
        this.findAt = bounds ?? null;
      })
      .map(keyed ? (e) => e : tipOn(t, "home-search", tip));
  }

  // How many docs need you, which opens the pile of them, each with why it's where it is, and Next. Its rows stay as they were
  // while it's open, so none moves under the pointer. The red is only the dot, as everywhere.
  needing(t, { rows, unread, next }, width, half, stays, counts = true) {
    if (!this.pile.open || !this.piled) this.piled = rows;
    const many = rows.length,
      was = this.piled,
      mixed = was.some(({ stopped }) => stopped) && was.some(({ stopped }) => !stopped),
      { key, corner, line } = lookOf(t);
    const face = h_flex()
      .gap(DOT - 8)
      .items_center()
      .text_color(t.foreground)
      .child(rowMark(t, "blocked"))
      .child(figures(many, TEXT));
    const title = h_flex()
      .gap(12)
      .justify_between()
      .child(div().map(textStyle.label).text_color(t.foreground).child(needing(was.length)))
      .when(mixed, (e) => e.child("Stopped work first"));
    const lead = (stopped) => (stopped ? rowMark(t, "blocked") : div().size(6).rounded(3).bg(t.dim));
    const under = ({ name, why }) =>
      h_flex()
        .min_w(0)
        .gap(4)
        .when(Boolean(name), (e) => e.child(div().min_w(0).truncate().child(name)))
        .child(div().flex_none().child(why));
    return h_flex()
      .id("pile-shape")
      .flex_none()
      .ml(APART)
      .mr(half ? PAST : 0)
      .items_center()
      .rounded(corner)
      .bg(key)
      .when(counts, (e) =>
        e.child(
          this.pile.render(
            t,
            face,
            [
              ...was.map((row, i) => ({
                id: `pile-${row.key}`,
                label: row.title,
                under: under(row),
                lead: lead(row.stopped),
                here: row.on,
                end: row.on ? "Open now" : null,
                title: i ? null : title,
                line: unread > 0 && i === was.length - 1,
                action: () => {
                  if (!row.on) this.press(`next-ask=${row.key}`);
                },
              })),
              ...(unread > 0
                ? [
                    {
                      id: "pile-reading",
                      label: div().text_color(t.muted).child(`${unread} more to read, nothing to answer`),
                      mark: svg(`${OWN}/arrow-right.svg`).size(ICON).text_color(t.muted),
                      action: () => this.press("reading"),
                    },
                  ]
                : []),
            ],
            {
              width: Math.min(PILE, Math.max(width - (stays ? nextPx(width) : 0) - 2 * END - GAP, 240)),
              align: "right",
              tip: needing(many),
              icon: countPx(many),
            },
          ),
        ),
      )
      .when(stays && counts, (e) => e.child(div().w(1).h(14).flex_none().bg(line)))
      .when(stays, (e) => e.child(this.next(t, next, width)));
  }
  // `to` is where it goes, or null, and then it's dim.
  next(t, to, width) {
    const arrow = svg(`${OWN}/arrow-right.svg`).size(ICON).flex_none(),
      where = to?.answered
        ? "Back to one you've answered"
        : to?.inbox
          ? "Next, in the Inbox"
          : to?.back
            ? "Back to one you skipped"
            : null,
      says = to ? `${where ?? "Next"}: ${to.title}` : "No other doc needs you",
      short = width < ARROWED;
    return (
      to
        ? lit(t, "next-ask", h_flex())
            .cursor_pointer()
            .on_click((e) => this.press(isKept(e) ? "next-ask-pin" : "next-ask"))
        : h_flex().id("next-ask")
    )
      .h(ROW)
      .w(nextPx(width))
      .flex_none()
      .gap(6)
      .items_center()
      .justify_center()
      .text_size(TEXT)
      .map(textStyle.label)
      .text_color(to ? t.foreground : t.dim)
      .accessibility_label(says)
      .when(!short, (e) => e.child("Next"))
      .child(arrow)
      .map(tipOn(t, "next-ask", to ? { title: where ?? "Next doc that needs you", under: to.title } : says));
  }

  // What the pages and the Inbox show, a lane or one of its projects, over a page with no doc, once there's more than one (projects.js).
  project(t) {
    const name = only(),
      row = (id, label, value) => ({
        id: `project-${id}`,
        label,
        checked: name === value,
        action: () => showOnly(value),
      });
    return this.projects.render(
      t,
      div()
        .max_w(PROJECT)
        .truncate()
        .text_color(this.projects.open ? t.foreground : t.muted)
        .child(name ?? ALL),
      [
        { ...row("all", ALL, null), line: true },
        ...lanes().flatMap(({ name, inside }) => [
          { ...row(name, name, name), ...(laneSays(name) && { end: laneSays(name) }) },
          // A repo can be called "all" or have a lane's name.
          ...inside.map((one) => row(`repo-${one}`, div().pl(16).truncate().text_color(t.muted).child(one), one)),
        ]),
      ],
      { width: 210, tint: name && t.selected, tip: "What the pages and the Inbox show" },
    );
  }

  // The docs whose tab wasn't just closed. It's gone from the row with the press, before the page has answered, or the second of two
  // quick clicks lands on the same tab again. The one the page goes on to is lit meanwhile.
  left(docs, reading, cx) {
    for (const [key, one] of this.closing) {
      const doc = docs.find((doc) => doc.key === key);
      if (reading) one.at = Date.now(); // The page closes it once it has its docs.
      if (!doc || (doc.on && !one.on) || Date.now() - one.at >= CLOSES_MS) this.closing.delete(key); // Or it's up again.
    }
    if (!this.closing.size) return docs;
    this.returns ??= cx.timer.after(CLOSES_MS, (cx) => {
      this.returns = null;
      cx.notify();
    });
    const stays = (doc) => doc && !this.closing.has(doc.key),
      at = docs.findIndex((doc) => doc.on),
      next = at < 0 || stays(docs[at]) ? docs[at] : (docs.slice(at).find(stays) ?? docs.slice(0, at).findLast(stays));
    return docs.filter(stays).map((doc) => (doc.on === (doc === next) ? doc : { ...doc, on: doc === next }));
  }

  // Only while there's something ahead, and with no hole beside Back while there isn't. What's after it makes room, which never happens under
  // the pointer: it opens at once under a press on Back, which is before it, and otherwise waits until the pointer is off the row.
  forward(t, ahead) {
    const arrow = `${OWN}/arrow-right.svg`;
    if (this.isAhead === undefined || !this.isIn || (ahead && this.motion.has("back"))) this.isAhead = ahead;
    return this.slides(div().id("forward-place"), this.isAhead)
      .opacity(ahead && this.isAhead ? 1 : 0)
      .child(
        div()
          .ml(2)
          .child(
            ahead && this.isAhead
              ? iconButton("forward", arrow, true, t, () => this.press("forward"), "Forward")
              : h_flex().size(ROW).justify_center().child(svg(arrow).size(ICON).text_color(t.muted)), // What fades.
          ),
      );
  }
  // As wide as Forward with its gap, or not there.
  slides(el, isOpen) {
    return el
      .w(isOpen ? ROW + 2 : 0)
      .h(ROW)
      .flex_none()
      .overflow_hidden()
      .transition("width", isStill() ? HELD : SLIDE)
      .transition("opacity", isStill() ? HELD : COMES);
  }

  // Which page it is, and beside it the menu that goes to the others. A press on the name goes to that page's own front, and `front` says in a few
  // words what that is. It's null for a page that's there already, whose name opens the menu too, so a press always does something.
  // On Docs, and so over a doc, the menu has the docs whose tab closed too, the last one first.
  name(t, page, reading, short, front, { closed: gone = [], together = 0 }) {
    const closed = page.id === "docs" ? gone : [],
      wide = 2 * NAME_PAD + (short ? ICON : Math.ceil(textPx(page.name, TEXT))),
      others = closed.length ? "Other pages, and docs you closed" : "Go to another page",
      { corner, line } = lookOf(t);
    /** @type {MenuRow[]} */
    const rows = PAGES.map(({ id, name, icon }) => ({
      id: `page-${id}`,
      label: name,
      lead: svg(icon).size(ICON),
      checked: id === page.id,
      action: () => {
        if (reading || id !== page.id) this.press(`page=${id}`);
      },
    }));
    if (closed.length) rows.at(-1).line = true;
    // How long ago is worked out as the menu opens and stays so while it's open, so nothing draws again for it.
    this.openedAt = this.pages.open ? (this.openedAt ?? Date.now()) : null;
    const ends = ({ left, at }) =>
      at && this.openedAt
        ? h_flex()
            .gap(8)
            .children([left, div().text_color(lookOf(t).faint).child(agoShort(at, this.openedAt))].filter(Boolean))
        : left;
    /** @type {MenuRow[]} */
    const back = closed.map((doc, i) => ({
      id: `closed-${doc.key}`,
      title: i ? null : together > closed.length ? `Last ${closed.length} closed` : "Recently closed",
      label: doc.title,
      end: ends(doc),
      action: () => this.press(`open=${doc.key}`),
    }));
    // Until the docs are read there's no telling which of them are still there.
    if (closed.length && together > 1) {
      back.at(-1).line = true;
      back.push({
        id: "bring-back",
        label: `Bring back all ${together}`,
        lead: svg(`${OWN}/undo.svg`).size(ICON),
        action: () => this.press("bring-back"),
      });
    }
    const says = front ?? others;
    const name = lit(t, "page-name", h_flex())
      .h(ROW)
      .w(wide)
      .flex_none()
      .items_center()
      .justify_center()
      .cursor_pointer()
      .text_size(TEXT)
      .map(textStyle.label)
      .text_color(t.foreground)
      .accessibility_label(`${page.name}: ${says}`)
      .on_mouse_down("left", ({ bounds }) => {
        // A press beside an open menu shuts it just before this is heard, and the click after it would have it open again.
        this.wasUp = this.pages.open || Date.now() - this.pages.shutAt < SAME_PRESS;
        if (bounds) this.pages.box = bounds;
      })
      // The second press of a double click lands where the first one went, which is no wish for the menu.
      .on_click((e, cx) => {
        if (isTwice(e)) return;
        if (front) this.press("front");
        else if (!this.wasUp) this.pages.setOpen(true, cx);
      })
      .when(!this.pages.open, (e) => e.map(tipOn(t, "page-name", says)))
      .child(short ? svg(page.icon).size(ICON) : page.name);
    // The pages are the first rows on each, a doc's too. What differs is what's under them.
    const menu = this.pages.render(t, svg(`${OWN}/chevron-down.svg`).size(ICON), [...rows, ...back], {
      width: closed.length ? Math.min(CLOSED_WIDE, this.width - 16) : PAGES_WIDE,
      tip: others,
      icon: TO_PAGES,
      beside: [name, div().w(1).h(14).flex_none().bg(line)],
    });
    // Beside both and not in them, so a press on it does neither. It ends where the name does, so it never lies over the arrow.
    const dot = onHeading(t, PAGE_PARTS[page.id] ?? page.id, this.copyChange, wide - DOT_HIT);
    return h_flex()
      .id("page-shape")
      .relative()
      .flex_none()
      .mx(APART - 2)
      .items_center()
      .rounded(corner)
      .child(menu)
      .children(dot ? [dot] : []);
  }

  // Outside the strip, so even scrolling and dragging a pinned tab leave it first. Alternate the two sides
  // of the usual icon fade as the day turns, waiting for the pointer to leave.
  todayTab(t, { on, phase, news }) {
    const id = "today-tab";
    this.phase ??= phase;
    if (this.phase !== phase && !this.motion.has(id)) {
      this.lastPhase = this.phase;
      this.phase = phase;
      this.otherSide = !this.otherSide;
    }
    const ink = on || this.motion.has(id) ? t.foreground : t.muted,
      now = `${OWN}/today-${this.phase}.svg`,
      was = this.lastPhase ? `${OWN}/today-${this.lastPhase}.svg` : now,
      picture = swap(t, "today-icon", this.otherSide, this.otherSide ? was : now, this.otherSide ? now : was),
      // On a tile as the pinned docs beside it are, since it's a page to be on as they are, and the arrows and the house are not.
      icon = pinTile(t, { picture }, { ink });
    return toggleButton(id, icon, on, "Today", t, () => this.press(`open=${TODAY}`)).when(news, (e) =>
      e.child(ringedDot(t, ...tileCorner(this.high), { ground: on ? t.selected : t.background }).id("today-news")),
    );
  }

  // The open docs, each tab as wide as its name and what it has at its end (tab-strip.js), also while it's not the one being read, so going to
  // another changes no width. One open alone is a title, in all the room there is, and where only one would fit, it's the one being read, with
  // the others in its list.
  docs(t, given, cx) {
    this.strip.labels.inFont(t);
    this.pins.names.inFont(t);
    const { strip, asks, drag } = this,
      all = this.arrange(this.ahead.over(given, "key", "on")),
      names = all.map((doc) => doc.name),
      whole = this.room || Infinity;
    const pinning = new Set(); // The docs that stand small before the tabs, the open one of them with its name.
    // Whether a tab's pin is in the place of its ×. One just let go stays until the pointer has left it, so the next press there undoes the
    // last and never closes the doc.
    const held = (doc) => doc.kept || this.pressedPin?.key === doc.key,
      tail = (doc) => (doc.unsent ? MARKED : 0) + (held(doc) ? PINNED : 0),
      labels = (doc) => (this.pins.names.sizes.has(doc.key) || pinning.has(doc) ? this.pins.names : strip.labels),
      // A pinned one has no ×, and the mark of unsent comments stays beside it.
      wants = (doc) => {
        const size = labels(doc).size(doc.key, doc.name);
        return NAMED + SIDE + tail(doc) + namePx(doc.name, size) + spare(doc, size);
      },
      // The bit more room a short name's tab has for the ×, all of it after the name, or its picture would move as it's pinned.
      spare = (doc, size) =>
        held(doc)
          ? 0
          : besideName(doc.name, SIDE + tail(doc) - (doc.unsent ? MARKED : 0), size) - namePx(doc.name, size);
    this.pins.leads = Boolean(this.ahead.goes);
    const { pins, takes: pinTakes, seam, hidden } = this.pinsIn(all, whole, held, wants, cx);
    for (const doc of pins) {
      pinning.add(doc);
      strip.left(doc.key);
    }
    const open = all.slice(pins.length),
      at = open.findIndex((doc) => doc.on),
      fixed = pinTakes.reduce((sum, one) => sum + one, 0) + seam,
      room = whole - fixed;
    strip.fit(
      open.map((doc) => ({ id: doc.key, name: doc.name, want: wants(doc) })),
      room,
      {
        of: this.width,
        open: drag.isUp ? null : (open[at]?.key ?? null),
        gap: GAP,
        button: GAP + morePx(open.length, true),
      },
      cx,
    );
    // One that shrinks is let go of only once the pointer is off the row, or what was just pressed would move out from under it.
    if (this.regroups || pins.some((doc) => this.pins.named.has(doc.key) && !doc.on)) strip.waits = true;
    const { fits } = strip,
      alone = all.length === 1 && !pins.length && !strip.last.closed, // The last one keeps its tab until the pointer has left, so its × is still under it.
      solo = !fits && at >= 0 && strip.seen < 2 * (NARROW + GAP),
      sideways = !fits && !solo,
      title = alone || solo;
    const drawn = solo ? [open[at]] : open;
    // The bar under tabs that go sideways lifts them, and the tiles before them too, so every picture is at one height.
    this.rise = sideways ? -BAR_ROOM : 0;
    this.high = sideways ? 32 - BAR_ROOM : ROW;
    if (this.list.open && (fits || solo)) this.list.setOpen(false, null);
    if (this.pinList.open && !hidden.length) this.pinList.setOpen(false, null);
    const pinTake = new Map(pins.map((doc, i) => [doc.key, pinTakes[i]]));
    drag.lay(
      [...pinTake.keys(), ...(pins.length ? [SEAM] : []), ...drawn.map((doc) => doc.key)],
      new Map([...pinTake, [SEAM, seam], ...strip.last.takes]),
      cx,
      pins.length && pins.length + 1,
    );
    // Among all of them, so a doc has the same letters pinned or not, and keeps them as another's photo comes.
    const letters = pinLetters(all.map((doc) => doc.name)),
      tile = (doc, look) => pinTile(t, { photo: doc.photo, letters: letters[all.indexOf(doc)] }, look);
    const { up } = drag;
    const lists = (doc) => doc.asks || (solo && doc.on && !pinning.has(doc)),
      wide = (doc) =>
        pinning.has(doc)
          ? Math.max(0, pinTake.get(doc.key) - GAP)
          : title
            ? Math.min(room, wants(doc) + (solo ? MARKED : 0))
            : strip.wide(doc.key);
    // Each press gives its own `cx`: Herdr refuses the draw's by then, and the press ended there, so it took a second one.
    const go = (command, doc, cx) => {
      if (command === "close" && doc.kept) return this.pins.nudge(doc.key, cx); // The page would leave it open too (`closeByHand`).
      asks.close(cx);
      // Under the pointer the one you leave keeps its name, so only a pin that gets its own moves the row.
      const ahead = command === "open" && !doc.on;
      if (ahead && keepsKeys(`open=${doc.key}`)) run("pane.focus", { pane: this.pane }); // What you type next is never the last pane's.
      if (ahead)
        this.ahead.go(
          doc.key,
          () => this.press(`open=${doc.key}`),
          pinning.has(doc) && !this.pins.named.has(doc.key),
          cx,
        );
      else this.press(`${command}=${doc.key}`);
      if (command === "close") {
        this.closing.set(doc.key, { at: Date.now(), on: doc.on });
        cx.notify();
      }
      strip.pressed();
    };
    // A tab as the row has it and, `lifted`, as it is under the pointer, where it only looks the same.
    const tabOf = (doc, i, lifted = false) => {
      const id = `tab-${doc.key}`,
        pinned = pinning.has(doc),
        small = pinned && !this.pins.named.has(doc.key), // Its tile alone.
        shows = pinned || solo || fits || strip.shows(i),
        titled = title && !pinned,
        listed = lists(doc) && shows,
        boxed = doc.on && (pinned || (!alone && !solo)),
        plain = lifted || drag.isOn, // Nothing lights up or says anything while one is dragged.
        lone = solo && doc.on && !pinned, // Its list has the others, which show nowhere else.
        after = SIDE + tail(doc) + (lone ? MARKED : 0),
        size = labels(doc).size(doc.key, doc.name),
        // A pinned one's words, which are there unseen before they come and while they go.
        words = pinned && !lifted ? this.pins.words.get(doc.key) : undefined,
        most = (words ? words - GAP : wide(doc)) - NAMED - after,
        kept = doc.unsent ? MARKED : 0, // It stays beside the ×.
        { least, cross } = besideCross(most, after - kept),
        closes = cross && !held(doc),
        points = this.motion.has(id) || this.motion.has(`close-${doc.key}`),
        crossed = !lifted && strip.cross.show(doc.key, points, !plain && closes),
        named = crossed ? least : most;
      const { corner, rim, page } = lookOf(t),
        tall = this.high;
      const face = doc.on || doc.asks || lifted ? t.foreground : t.muted,
        fill = titled ? NO_FILL : boxed ? page : lifted ? liftedTab(t) : small ? NO_FILL : lookOf(t).tab.rest,
        over = boxed ? NO_FILL : titled || small ? t.hover : lookOf(t).tab.over,
        // What its picture and its dot stand on, the lowest first.
        grounds = [t.background, fill, points && !plain ? over : NO_FILL];
      const filled = small && !boxed ? lookOf(t).tab.rest : boxed ? fill : grounds.reduce(seenOver),
        fills = pinned && !lifted && Boolean(words);
      const beside = (e) =>
        e
          .child(
            div()
              .id(`tab-name-${doc.key}`)
              .min_w(0)
              .map((e) =>
                plain || small || listed || (doc.name === doc.title && !isCut(doc.name, named, size))
                  ? e
                  : e.map(tipOn(t, `tab-name-${doc.key}`, doc.title, { cut: TEXT, px: Infinity })),
              )
              .map((e) => tabName(e, doc.name, named, size, { names, least, most })),
          )
          .children(
            [
              doc.unsent > 0 && !small && unsentMark(),
              !crossed && lone && listed && svg(`${OWN}/chevron-down.svg`).size(ICON).flex_none().text_color(t.muted),
              held(doc) && this.pin(t, doc, plain || small).ml(-2),
            ].filter(Boolean),
          );
      const unsentMark = () =>
        h_flex()
          .id(`unsent-${doc.key}`)
          .flex_none()
          .text_color(t.muted)
          .map(tipOn(t, `unsent-${doc.key}`, `${count(doc.unsent, "comment")} not sent`))
          .child(svg(`${OWN}/message-square.svg`).size(ICON));
      const el = (plain ? h_flex().id(id).relative().rounded(corner) : lit(t, id, h_flex(), { color: over }))
        // The short pane header has 32px for the tab and its bar together.
        .relative()
        .h(tall)
        .map((e) =>
          pinned
            ? drag.sized(e, doc.key, wide(doc), GAP)
            : titled
              ? e.min_w(0).w(wide(doc))
              : drag.isMoving && !lifted
                ? drag.sized(
                    e.when(drag.resizes(doc.key), (e) => e.overflow_hidden()),
                    doc.key,
                    wide(doc),
                    GAP,
                  )
                : strip.sized(e, wide(doc)),
        )
        .flex_none()
        .pl(TILED)
        .pr(small ? TILED : crossed ? CROSS_ROOM : SIDE - (held(doc) ? PIN_PAST : 0))
        // What's behind the edge comes out as it widens.
        .when(pinned, (e) => e.overflow_hidden())
        .gap(BESIDE_NAME)
        .items_center()
        .cursor_pointer()
        .text_size(TEXT)
        .map(textStyle.label)
        .text_color(face)
        .when(!titled && !fills, (e) => e.bg(fill))
        // It goes with the name, and as fast.
        .when(fills, (e) =>
          e.child(
            div()
              .id(`tab-fill-${doc.key}`)
              .absolute()
              .inset_0()
              .rounded(corner)
              .bg(filled)
              .opacity(boxed || !small ? 1 : 0)
              .transition("opacity", boxed || !small ? HELD : FILL_GOES),
          ),
        )
        // Off the row, it has the edge of everything that floats.
        .when(lifted, (e) => e.child(div().absolute().inset_0().rounded(corner).border_1().border_color(rim)))
        .when(!plain, (e) => e.hover((s) => s.text_color(t.foreground)))
        .when(!lifted && !shows && !strip.moving && !this.pins.isMoving && !drag.isMoving, (e) => e.invisible())
        .accessibility_label(doc.title)
        .when(!plain, (e) => e.on_mouse_move((_e, cx) => strip.onTab(id, this.motion, cx)))
        .on_click((_e, cx) => {
          if (drag.isOn || drag.landed === doc.key || this.slid) return;
          if (doc.on && listed) asks.press(id, cx);
          else go("open", doc, cx);
        })
        .on_mouse_down("left", (e, cx) => {
          this.slid = e.click_count > 1 && this.lastTab !== doc.key; // The second press of two, on a tab that came under the pointer after the first.
          if (!this.onButton && !titled) {
            drag.pressed(e, doc.key);
            cx.notify();
          }
          this.onButton = false;
          this.lastTab = doc.key;
          this.lastPin = this.pinDown; // Herdr tells what's in the tab first.
          this.pinDown = null;
        })
        // Pressed and let go on the same tab, as a browser has it, so a slip off it closes nothing.
        .on_mouse_down("middle", () => {
          this.middle = doc.key;
        })
        .on_mouse_up("middle", (_e, cx) => {
          if (this.middle === doc.key) go("close", doc, cx);
          this.middle = null;
        })
        .on_mouse_down("right", (e, cx) => {
          cx.stop_propagation();
          asks.close(cx);
          strip.covered(this.motion, cx);
          openMenu(
            e.position,
            { width: 170, height: menuTall(2) },
            {
              tab: "doc",
              target: { key: doc.key, pinned: Boolean(doc.kept), pane: this.pane },
            },
          );
        })
        .when(small && !plain && !listed, (e) => e.map(tipOn(t, id, this.pinSays(doc))))
        .child(
          tile(doc, { ink: points ? t.foreground : face, grounds: grounds.filter((color) => color !== NO_FILL) }).map(
            (e) => (small ? this.pins.nudges(doc.key, e) : e.relative()),
          ),
        )
        // On its corner in every state, as on any picture, so opening one or pinning it moves no dot.
        .when(Boolean(doc.asks || doc.news), (e) => e.child(this.cornerMark(t, doc, grounds.reduce(seenOver), tall)))
        // Its list says a cut title in full. A tab with none has a tooltip, where its name is cut or shorter than the title.
        .when(small && doc.unsent > 0, (e) => e.child(unsentMark()))
        .map((e) =>
          pinned && !lifted
            ? words
              ? e.child(
                  beside(
                    this.pins
                      .beside(h_flex(), doc.key, words - GAP - NAMED - SIDE + (held(doc) ? PIN_PAST : 0))
                      .gap(BESIDE_NAME),
                  ),
                )
              : e
            : small
              ? e
              : beside(e),
        )
        .when(closes && !plain, (e) =>
          e.child(
            shortButton(t, `close-${doc.key}`, 20, { color: t.dim })
              .absolute()
              .top((tall - 20) / 2)
              .right(4)
              .when(!crossed, (e) => e.opacity(0))
              .accessibility_label("Close")
              .map(tipOn(t, `close-${doc.key}`, "Close"))
              .map((el) =>
                strip.cross.button(
                  doc.key,
                  el,
                  (e) => {
                    this.onButton = true;
                    this.twice = e?.click_count > 1 && this.lastTab === doc.key;
                  },
                  (_e, cx) => {
                    if (!this.twice) go("close", doc, cx);
                  },
                ),
              )
              .child(svg(`${OWN}/x.svg`).size(12)),
          ),
        );
      if (lifted) return el;
      return listed
        ? asks.under(
            t,
            id,
            el,
            plain
              ? null
              : this.listOf(
                  t,
                  doc,
                  small || isCut(doc.name, named, size),
                  solo && !pinned ? open.filter((other) => !other.on) : [],
                  tile,
                ),
            this.width - 16,
          )
        : div().id(`row-${id}`).flex_none().child(el);
    };
    // Each in its place. The dragged one leaves its room behind, with a soft slot to say so.
    const placed = (doc) => {
      const away = up?.id === doc.key;
      const pinned = pinning.has(doc);
      return drag
        .slot(doc.key)
        .map((el) => labels(doc).measure(el, doc.key, doc.name, textStyle.label))
        .when(pinned, (e) => this.pins.sized(e, wide(doc) + GAP))
        .when(!title && !pinned, (e) => strip.sized(e, wide(doc) + GAP))
        .child(
          div()
            .when(away, (e) => e.opacity(0))
            .child(tabOf(doc, open.indexOf(doc))),
        )
        .when(away, (e) => e.child(landingSlot(t).inset_0()));
    };
    // Off the row, on the row's own color, since the open one's fill is see-through.
    const lifted = (docs) =>
      docs
        .filter((doc) => doc.key === up?.id)
        .map((doc) =>
          drag
            .lifted()
            .rounded(lookOf(t).corner)
            .bg(t.background)
            .map(raised.tip)
            .child(tabOf(doc, open.indexOf(doc), true)),
        );
    // One behind the count, which closes up with its words as it goes there.
    const tucked = (doc) =>
      this.pins
        .sized(drag.slot(doc.key), 0)
        .when(this.pins.words.has(doc.key), (e) => e.overflow_hidden().child(tabOf(doc, -1)));
    const pinShows = pins.filter((doc) => !hidden.includes(doc));
    asks.only([...pinShows, ...drawn].filter(lists).map((doc) => `tab-${doc.key}`));
    return (
      h_flex()
        .id("tab-room")
        .flex_1()
        .min_w(0)
        .items_center()
        .gap(GAP)
        .on_size_change((size, cx) => {
          this.room = size.width / (settings().zoom ?? 1);
          cx.notify();
        })
        .on_hover((inside, cx) => strip.hover(inside, cx))
        .on_mouse_move((_e, cx) => strip.moved(cx))
        // Only while a tab is held, so nothing here runs for every move in the window.
        .when(Boolean(drag.press), (e) => e.on_window_mouse_move((e, cx) => drag.moved(e, cx)))
        .on_window_mouse_up("left", (_e, cx) => drag.dropped(cx))
        .on_window_mouse_up("middle", (_e, cx) => {
          cx.timer.after(1, () => {
            this.middle = null;
          });
        })
        .when(drag.isOn, (e) => e.child(dragCursor("grabbing")))
        .on_scroll_wheel((e, cx) => {
          if (!solo && !drag.press && strip.wheel(e, cx, settings().zoom ?? 1)) asks.close(cx);
        })
        // Before what goes sideways, so they're always there to go back to. One that doesn't show keeps an empty slot, which it opens from.
        .when(pins.length > 0, (e) =>
          e.child(
            h_flex()
              .id("pinned-docs")
              .relative()
              .mt(this.rise)
              .flex_none()
              .children([...pins.map((doc) => (hidden.includes(doc) ? tucked(doc) : placed(doc))), ...lifted(pins)])
              .when(hidden.length > 0, (e) =>
                e.child(
                  div()
                    .flex_none()
                    .mr(GAP)
                    .child(this.restOfPins(t, hidden, tile)),
                ),
              )
              .mr(PINS_APART - GAP), // The row has a gap of its own after it.
          ),
        )
        .child(
          h_flex()
            .id("open-docs")
            .min_w(0)
            // Nothing is cut where all fit, so a lifted one has its whole shadow, and where they don't there's room for it over and under.
            .when(!(drag.isUp || drag.isMoving) || !fits, (e) => e.overflow_hidden())
            .when(drag.isUp && !fits, (e) => e.py(8).my(-8))
            .map((e) =>
              // A swipe draws only what's in this, so it's as wide as the room for tabs, and the list's button stays where it is.
              fits || solo ? e : this.pins.strips(e.flex_none().w(drag.ends(strip.seen) - GAP), drag.isMoving),
            )
            // In the same boxes however many fit and whether or not they have a list, or Herdr takes a tab for a new one and never says the pointer left it.
            .child(
              strip.draw(() =>
                (fits || solo
                  ? h_flex().id("open-strip").relative().min_w(0)
                  : strip.place(h_flex().id("open-strip")).flex_none()
                )
                  // The one off the row is last, so it's over the ones it passes.
                  .children([...drawn.map(placed), ...lifted(drawn)])
                  .when(!fits && !solo, (row) =>
                    h_flex()
                      .relative()
                      .w(strip.shown - GAP)
                      .pb(BAR_ROOM)
                      .child(row)
                      .children(strip.bar(t, "open", strip.shown - GAP)),
                  ),
              ),
            ),
        )
        .when(!fits && !solo, (e) => e.child(this.rest(t, open, tile)))
    );
  }

  // The pinned docs that stand small before the tabs, how much each takes with its gap, what's after them, and those behind their count. None
  // does where that leaves the other tabs too little: then they're tabs like the rest, in one row or one list.
  pinsIn(all, room, held, wants, cx) {
    // One you let go of goes to the others once the pointer is off the row, and one pinned elsewhere meanwhile comes to these then.
    const stays = (doc) => held(doc) || (this.holds && this.pins.takes.has(doc.key)),
      ends = all.findIndex((doc) => !stays(doc)),
      pins = ends < 0 ? all : all.slice(0, ends),
      isHidden = (hidden) => pins.filter((doc) => hidden.some(({ key }) => key === doc.key)),
      shared = this.pins.share(
        pins.map((doc) => ({
          key: doc.key,
          on: doc.on,
          more: doc.unsent ? MARKED : 0,
          want: wants(doc) + GAP,
        })),
        all.slice(pins.length).map((doc) => wants(doc) + GAP),
        room,
        { gap: GAP, countPx: (hidden) => morePx(hidden.length, isHidden(hidden).some(isLit)) + GAP },
        cx,
      );
    return shared
      ? { ...shared, pins, hidden: pins.filter((doc) => shared.hidden.includes(doc.key)) }
      : { pins: [], takes: [], seam: 0, hidden: [] };
  }
  // The dot on a doc's picture: red for what needs you, and blue for what's new since you read it.
  cornerMark(t, doc, ground, tall) {
    return ringedDot(t, ...tileCorner(tall), { ground, ...(doc.asks && { color: stateColor(t, "blocked") }) });
  }
  pinSays({ title, news, unsent }) {
    const under = [news && "New since you read it", unsent > 0 && `${count(unsent, "comment")} not sent`].filter(
      Boolean,
    );
    return under.length ? { title, under: under.join(", ") } : title;
  }
  // The pinned docs past the first few.
  restOfPins(t, hidden, tile) {
    const asking = hidden.some((doc) => doc.asks),
      isNew = hidden.some((doc) => doc.news);
    return this.pinList.render(
      t,
      h_flex()
        .gap(6)
        .items_center()
        .when(asking, (e) => e.child(rowMark(t, "blocked")))
        .when(!asking && isNew, (e) => e.child(unreadDot(t)))
        .child(`+${hidden.length}`),
      hidden.map((doc) => ({
        id: `pin-list-${doc.key}`,
        label: doc.name,
        lead: tile(doc, { grounds: [t.popover] }),
        mark: doc.asks
          ? rowMark(t, "blocked")
          : doc.news
            ? unreadDot(t)
            : doc.unsent
              ? svg(`${OWN}/message-square.svg`).size(ICON).text_color(t.muted)
              : null,
        action: () => this.press(`open=${doc.key}`),
      })),
      {
        width: 340,
        tip: count(hidden.length, "more pinned doc"),
        icon: morePx(hidden.length, asking || isNew),
        tint: lookOf(t).tab.rest,
        lead: PIN_TILE,
        high: this.high,
      },
    );
  }

  // The tabs in the order they're drawn: the page's, with the pinned ones first. While the pointer is on the row or on a pin just pressed
  // each stays where it is, and the pinned one slides to the others once it has left.
  arrange(open) {
    const dropped = this.drag.sent, // Also in the draw that finds the page has kept it, which forgets it.
      placed = this.drag.inOrder(open, (doc) => doc.key),
      // Pinned from its menu or by Next, a tab goes to the others at once, since the pointer isn't on it.
      elsewhere = open.some((doc) => this.stood.includes(doc.key) && this.pinned.has(doc.key) !== Boolean(doc.kept)),
      holds = this.pressedPin || this.drag.press || (this.strip.over && !elsewhere);
    this.holds = Boolean(!dropped && holds);
    let now = placed;
    if (this.holds) {
      now = this.stood.map((key) => open.find((doc) => doc.key === key)).filter(Boolean);
      open.forEach((doc, i) => {
        if (!now.includes(doc)) now.splice(now.indexOf(open[i - 1]) + 1, 0, doc);
      });
    }
    this.stood = now.map((doc) => doc.key);
    this.pinned = new Set(now.filter((doc) => doc.kept).map((doc) => doc.key));
    this.regroups = now.some((doc, i) => doc !== open[i]);
    return now;
  }
  // The places a tab can be dragged to: among the pinned ones for one of those, and else after them.
  spanOf(key) {
    const many = this.pinned.size,
      at = this.stood.indexOf(key);
    return this.pinned.has(key) ? [0, Math.max(many - 1, at)] : [Math.min(many, at), this.stood.length - 1];
  }

  // Whether a pinned one would go behind the count past the first few.
  mayTuck(key) {
    return this.pins.tucks && this.pinned.has(key) && !this.pins.named.has(key);
  }
  // A slip off it and back in under PIN_SLIP looks is no leaving. Nor is it one while the pointer holds still: Herdr doesn't say it's on
  // what came under it as the tab before closed.
  settlePin(cx) {
    const pressed = this.pressedPin;
    if (!pressed) return;
    const { inside, movedAt } = this.strip,
      went = movedAt !== pressed.movedAt || (pressed.inside && !inside);
    pressed.off = !went || this.motion.has(`pintab-${pressed.key}`) ? 0 : pressed.off + 1;
    if (pressed.off <= PIN_SLIP) return;
    this.pressedPin = null;
    cx.notify();
  }

  // The pin of a pinned tab, which lets go of it, and pins it again until the pointer has left. What pins one is its menu.
  pin(t, doc, plain = false) {
    const { key, on, kept } = doc,
      id = `pintab-${key}`,
      free = `${OWN}/pin.svg`,
      held = `${OWN}/pin-fill.svg`;
    if (plain)
      return h_flex()
        .size(20)
        .flex_none()
        .items_center()
        .justify_center()
        .text_color(!kept ? t.dim : on ? t.foreground : t.muted)
        .child(svg(kept ? held : free).size(12));
    return (
      lit(t, id, h_flex(), { radius: nested(lookOf(t).corner, 4) })
        .when(Boolean(kept), (e) => this.pins.nudges(key, e))
        .size(20)
        .flex_none()
        .items_center()
        .justify_center()
        .cursor_pointer()
        // Not by `hover`, which its picture doesn't hear.
        .text_color(this.motion.has(id) || (kept && on) ? t.foreground : kept ? t.muted : t.dim)
        .accessibility_label(kept ? "Unpin" : "Pin")
        .map(tipOn(t, id, kept ? "Unpin" : "Pin"))
        // The quick presses after one on something else, like the × of the tab that was here, do nothing.
        .on_mouse_down("left", (e) => {
          this.onButton = true;
          this.stray = e?.click_count > 1 && (this.stray || this.lastPin !== key);
          this.pinDown = key;
        })
        .on_click((_e, cx) => {
          cx.stop_propagation();
          if (this.stray) return;
          const { inside, movedAt } = this.strip;
          this.pressedPin = { key, off: 0, inside, movedAt };
          this.press(`pin=${key}`);
        })
        .child(swap(t, `${id}-icon`, kept, free, held, 12))
    );
  }

  // What's to answer in an open doc: its questions, or what it asks where that's none of them.
  listOf(t, { key, title, asks, questions = [], ask }, cut, others, tile) {
    const heading = cut
      ? title
      : questions.length
        ? count(questions.length, "question open", "questions open")
        : asks
          ? "Needs you"
          : null;
    if (!heading && !ask && !others.length) return null; // Its tab says it all.
    const go = (command) => () => this.press(command);
    return {
      heading,
      rows: questions.length
        ? questions.map((one) => ({
            id: `ask-${one.key}`,
            ask: { id: one.id, title: one.title, options: one.pick ? [one.pick] : [] },
            action: go(`ask=${key}#${one.key}`),
          }))
        : ask
          ? [{ id: "ask-doc", ask: { id: null, title: ask }, action: go(`open=${key}`) }]
          : [],
      more: "Also open",
      others: others.map((doc) => ({
        id: `also-${doc.key}`,
        action: go(`open=${doc.key}`),
        el: h_flex()
          .gap(8)
          .items_center()
          .child(tile(doc, { grounds: [t.popover] }))
          .child(div().flex_1().min_w(0).truncate().child(doc.name))
          .when(doc.asks, (e) =>
            e.child(
              h_flex()
                .flex_none()
                .gap(6)
                .items_center()
                .text_color(t.muted)
                .child(rowMark(t, "blocked"))
                .when(doc.questions?.length > 0, (el) => el.child(count(doc.questions.length, "question"))),
            ),
          ),
      })),
    };
  }

  // The open docs that don't fit, those that need you first, with a dot when there's one. They stay as they were while it's open.
  rest(t, open, tile) {
    const out = open.filter((_doc, i) => !this.strip.shows(i)),
      asking = out.some((doc) => doc.asks);
    if (!this.list.open)
      this.unseen = [...out.filter((doc) => doc.asks), ...out.filter((doc) => !doc.asks)].map((doc) => doc.key);
    const rows = this.unseen.map((key) => open.find((doc) => doc.key === key)).filter(Boolean);
    return this.list.render(
      t,
      h_flex()
        .gap(6)
        .items_center()
        .when(asking, (e) => e.child(rowMark(t, "blocked")))
        .when(!asking, (e) => e.text_color(t.muted))
        .child(`+${out.length}`),
      rows.map((doc) => ({
        id: `tab-list-${doc.key}`,
        label: doc.name,
        lead: tile(doc, { grounds: [t.popover] }),
        mark: doc.asks
          ? rowMark(t, "blocked")
          : doc.unsent
            ? svg(`${OWN}/message-square.svg`).size(ICON).text_color(t.muted)
            : null,
        action: () => this.press(`open=${doc.key}`),
      })),
      {
        width: 340,
        tip: [
          count(out.length, "more open doc"),
          asking && count(out.filter((doc) => doc.asks).length, "needs you", "need you"),
        ]
          .filter(Boolean)
          .join(", "),
        align: "right",
        icon: morePx(out.length, asking),
        tint: lookOf(t).tab.rest,
        lead: PIN_TILE,
      },
    );
  }

  // What's wanted now and then, over every page: where pages open, and before it what a doc or the list of them has of its own.
  more(t, doc, groups = null) {
    return this.pageMenu.render(
      t,
      svg(`${OWN}/ellipsis.svg`).size(ICON),
      [
        ...(doc ? this.ofDocRows(t, doc) : groups ? [this.grouping(groups)] : []),
        ...(this.pageMenu.open ? [this.place()] : []),
      ],
      {
        width: 260,
        tip: doc ? "Find, font and more" : groups ? "By day or by kind, and more" : "Page position",
        align: "right",
        icon: true,
      },
    );
  }
  // How the list of docs is grouped. It's changed about once a month, so it isn't on the page.
  grouping(picked) {
    return {
      id: "view",
      title: "Group docs",
      label: "Group docs",
      choices: [
        { id: "day", label: "By day" },
        { id: "kind", label: "By kind" },
      ],
      picked,
      pick: (id) => this.press(`view=${id}`),
      line: true,
    };
  }
  // Where the page can be: the picked one is where pages open from now on, which a drag of a pane picks too (`notePlaceOf`). One that can't
  // work is off, and says why. Only while it's open: each asks Herdr for every pane, which was most of what a draw of this row took.
  place() {
    const off = whyNot(this.pane, "beside"); // The same for each side.
    return {
      id: "place",
      title: "Page position",
      label: "Page position",
      choices: Object.entries(PLACES).map(([id, [name, label]]) => ({
        id,
        label,
        icon: `${OWN}/${name}.svg`,
        tip: id === "tab" ? label : (off ?? label),
        off: id !== "tab" && Boolean(off),
      })),
      picked: usual(),
      pick: (id) => this.press(`move=${id}`),
    };
  }
  // Finding words in a doc, how it looks, and the marks it otherwise gives itself. Each font's name is in that font, and picking one or the
  // width leaves the menu open, so one press after another compares them on the doc under it.
  ofDocRows(t, { font: family, wide, read = null, done, plain = null }) {
    const find = {
      id: "find-open",
      label: "Find in this doc",
      end: findKey(),
      action: () => this.press("find"),
    };
    const windows = app()?.platform === "windows",
      faces = [uiFont(), ...SERIFS.map((font) => facesOf(font, windows).text)];
    const fonts = FONTS.map((font, i) => ({
      id: `font-${font.value}`,
      stays: true,
      checked: faces[i] === family,
      title: i ? null : "Font",
      line: i === FONTS.length - 1,
      label: div()
        .relative()
        .top(-(UP[font.value] ?? 0))
        .text_size(typeSize.summary)
        .line_height(LINE_TALL)
        .font_family(faces[i])
        .child(font.label),
      action: () => this.press(`font=${font.value}`),
    }));
    const width = {
      id: "full-width",
      label: "Full width",
      line: true,
      ...(wide == null
        ? { end: div().text_color(lookOf(t).faint).child("Needs a wider pane") }
        : { on: wide, action: () => this.press("wide") }),
    };
    const mark = [
      read != null && {
        id: "read-mark",
        label: read ? "Mark as unread" : "Mark as read",
        line: done == null,
        action: () => this.press("unread"),
      },
      done != null && {
        id: "mark-done",
        label: done ? "Mark as not done" : "Mark as done",
        line: true,
        action: () => this.press("done"),
      },
    ].filter(Boolean);
    // A page of a day is drawn, and this is the doc under it.
    const text =
      plain == null
        ? []
        : [
            {
              id: "plain-text",
              label: "Read as plain text",
              on: plain,
              line: true,
              action: () => this.press("plain-text"),
            },
          ];
    // What's done to the doc comes before how it looks, which is rarely changed.
    return [{ ...find, line: !mark.length && !text.length }, ...mark, ...text, ...fonts, width];
  }
}
