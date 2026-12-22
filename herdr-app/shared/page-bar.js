// The one row over Home, Agents, Docs and Activity: Back and Forward, which page it is, the open docs, and a doc's tools.
// Herdr puts a header over every pane, and a mod can't leave it off one, so a row in the page was a second one. The page
// says what its row holds, and tc-pane draws that in the header. A press runs the page's own command, as a key does.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { layoutOptions, run, setShared, settings, shared, spaces } from "herdr";
import { iconButton, textButton, toggleButton } from "./buttons.js";
import { PLACES, canOpen, closeHalf, onHalf, shownPlace } from "./docs-open.js";
import { figures, figuresPx } from "./figures.js";
import { count } from "./format.js";
import { textPx } from "./lines.js";
import { ICON, ROW, TEXT, UI_FONT, lookOf } from "./look.js";
import { Menu } from "./menu.js";
import { Motion, NO_FILL, lit } from "./motion.js";
import { pageIn, pageOf, stillOpen } from "./pages.js";
import { SERIFS } from "./serifs.js";
import { findKey } from "./shortcut.js";
import { TabStrip, evenly } from "./tab-strip.js";
import { tipOn } from "./tip.js";
import { needsTint, rowMark } from "./work-states.js";

// A tab's id -> what the row over the page in it holds, as the page's bar() has it.
const BAR = "tc.docs.bar", OWN = "mods/tc-docs";
export function sayBar(tab, bar) {
  const all = shared(BAR) ?? {};
  if (JSON.stringify(all[tab]) !== JSON.stringify(bar)) setShared(BAR, { ...stillOpen(all), [tab]: bar });
}
export const barIn = (tab) => shared(BAR)?.[tab] ?? { page: pageIn(tab) ?? "docs" };

export const nextWords = (many, short) => (short ? "more" : many === 1 ? "more needs you" : "more need you");
// The way on to the next doc that asks. `next` is { many, title }.
export function nextButton(t, id, { many, title }, short, onClick, quiet = false) {
  const says = nextWords(many, false);
  return textButton(id, h_flex().gap(4).child(div().text_color(t.needs_words).child(figures(many, TEXT))).child(nextWords(many, short)), t, onClick, null, quiet)
    .child(svg(`${OWN}/arrow-right.svg`).size(ICON).flex_none()).accessibility_label(`${many} ${says}. Next: ${title}`).map(tipOn(t, id, `Go to ${title}, in this tab`));
}

// Under TIGHT a doc's own name and tools need the room, so "Docs" is only its icon. Under SLIM Forward goes too, and under
// BARE the tabs, since each would show under eight letters of a title. From ROOMY the tabs keep Next's room free for good.
const TIGHT = 560, SLIM = 420, BARE = 360, ROOMY = 1000;
// LEAST is an open doc's tab once there are too many to show in full. Of my 185 titles 134 looked like another's in a tab
// of 90, half of them for their first word, "Report:". In one of 160 without that word, 2 do. MORE is what the button that
// lists them all has beside its words, its gap and the dot it can have too. A pane that would leave less than ALONE for
// the one being read has no such button.
const LEAST = 160, ALONE = 120, GAP = 4, MORE = 56;
// After the last button, which puts the × of a half right under the window's.
const END = 3;
const TOOL = ROW + 2, LINE = 13; // A tool with its gap, and the room before a group of them with its.
const shortNext = (width) => width < 700;
const nextPx = (many, width) => LINE + 46 + figuresPx(many, TEXT) + textPx(shortNext(width) ? "more" : many === 1 ? "more needs you" : "more need you", TEXT);
export const isZoomed = (tab) => Boolean(spaces().flatMap((s) => s.tabs).find((one) => one.id === tab)?.zoomed);
// The fonts a doc can be read in, as the arrow beside Aa lists them. A narrow row has no room for it, and Aa and Settings still do.
const FONTS = [{ value: "allo", label: "Sans", family: UI_FONT }, ...SERIFS];
// How far up each name goes to share its row's line with the check mark, since every font sits at its own height (measured on Windows at 1x).
const UP = { libron: -1, literata: 2, plex: 1, platypi: 1 };
const listsFonts = (width) => width >= TIGHT;
// That arrow is narrower than a tool and touches Aa, so the two read as one.
const ARROW = 20;
// Which presses hand the page the keyboard: not Find, whose box takes it, nor a font, whose list keeps it and stays open.
export const keepsKeys = (command) => command !== "find" && !command.startsWith("font=");
// How far the end of the button for a doc's sections is from the row's, so their list opens under it.
export const pastContents = ({ tools, next }, half, width, zoomed) => END + (zoomed ? TOOL : 0) + TOOL * [tools?.wide != null, tools?.serif != null, canOpen("beside")].filter(Boolean).length + (tools?.serif != null && listsFonts(width - (half ? LINE + TOOL : 0)) ? ARROW : 0) + (next ? nextPx(next.many, width - (half ? LINE + TOOL : 0)) : 0) + (half ? LINE + TOOL : 0);

export class PageBar {
  constructor(cx) {
    this.motion = new Motion();
    this.places = new Menu("place", cx); this.fonts = new Menu("fonts", cx); this.list = new Menu("tab-list", cx); this.strip = new TabStrip(cx);
    this.width = 0; this.room = 0;
  }

  // As a click in the page does, it gives the page the keyboard.
  press(command) { if (keepsKeys(command)) run("pane.focus", { pane: this.pane }); run(`tc-docs.press=${command}`); }

  // `pane` is Herdr's, with the page in it, and `bar` what the page says.
  draw(t, { pane, tab, zoomed }, bar, cx) {
    this.pane = pane;
    this.watching ??= cx.timer.every(200, (cx) => { this.places.closeIfLeft(cx); this.fonts.closeIfLeft(cx); this.list.closeIfLeft(cx); });
    const page = pageOf(bar.page), { back, forward, docs = [], tools: doc, next, waits = 0, split } = bar, open = page.id === "docs" ? docs : [];
    // The × of a half takes its own room.
    const half = onHalf(tab), width = this.width - (half ? LINE + TOOL : 0), tight = width < TIGHT, moves = canOpen("beside"), line = () => div().w(1).h(14).mx(5).flex_none().bg(t.border);
    const tool = (id, icon, tip, command, { on = false, off = false } = {}) => (on ? toggleButton(id, icon, on, tip, t, () => this.press(command)) : iconButton(id, icon, !off, t, () => this.press(command), tip));
    const glyph = (name) => `${OWN}/${name}.svg`, aa = () => div().text_size(14).line_height(1).font_family(doc.font).child("Aa");
    // The least room the tools take is that of every one some doc has, so going from one open doc to another moves no tab.
    const least = tight || open.length < 2 ? 0 : LINE + TOOL * (3 + [bar.widens, layoutOptions().docs_font, moves].filter(Boolean).length) + (layoutOptions().docs_font ? ARROW : 0) + (waits && width >= ROOMY ? nextPx(waits, width) : 0);
    const row = h_flex().flex_1().min_w(0).overflow_hidden().gap(2).items_center()
      .child(tool("back", glyph("arrow-left"), "Back", "back", { off: !back }))
      .when(width >= SLIM, (e) => e.child(tool("forward", glyph("arrow-right"), "Forward", "forward", { off: !forward })))
      .child(this.name(t, page, Boolean(doc), tight))
      .when(open.length > 0 && !tight, (e) => e.child(line()))
      .child(doc && width < BARE ? div().flex_1() : this.docs(t, open, cx))
      .child(h_flex().id("doc-tools").flex_none().gap(2).items_center().justify_end().min_w(least)
        .when(!tight && open.length > 0, (e) => e.child(div().w(LINE - 2).flex_none()))
        // First, so nothing beside it moves as it comes and goes.
        .when(doc?.changes != null, (e) => e.child(tool("changes", glyph("diff"), doc.changes ? "Hide what changed" : "Show what changed", "highlights", { on: doc.changes })))
        .when(Boolean(doc), (e) => e.child(tool("find-open", glyph("search"), `Find in this doc (${findKey()})`, "find", { on: doc.find })))
        // Always there, so nothing beside it moves as the list beside the text comes and goes. It has nothing to open while that one shows.
        .when(doc?.contents != null, (e) => e.child(tool("contents", glyph("list"), doc.beside ? "On this page is beside the text" : "On this page", "contents", { on: doc.contents, off: doc.beside })))
        .when(doc?.wide != null, (e) => e.child(tool("width", glyph("move-horizontal"), doc.wide ? "Readable width" : "Full width", "wide", { on: doc.wide })))
        .when(doc?.serif != null, (e) => e.child(h_flex().flex_none().child(tool("font", aa(), doc.serif ? "Switch to sans" : "Switch to serif", "font", { on: doc.serif }))
          .when(listsFonts(width), (e) => e.child(this.font(t, doc.font)))))
        .when(moves, (e) => e.child(this.place(t, split ?? "beside")))
        // Last, so it's under the pointer again on the next doc, whatever tools that one has.
        .when(Boolean(next && doc), (e) => e.child(line()).child(nextButton(t, "next-ask", next, shortNext(width), () => this.press("next-ask"), true))));
    // An even line height, or the words sit a pixel above their icons.
    return h_flex().id("page-bar").size_full().pl(8).pr(END).gap(2).items_center().line_height("20px").bg(t.background)
      .on_size_change((size, cx) => { this.width = size.width / (settings().zoom ?? 1); cx.notify(); }).child(row)
      .when(Boolean(zoomed), (e) => e.child(iconButton("unzoom", "mods/pane/unzoom.svg", true, t, () => run("pane.zoom", { pane }), "Show all panes")))
      // At the end, where every × of a pane or a window is, and apart from the rest, so what runs over in a sliver never
      // takes it along. A page in its own tab has the tab's.
      .when(half, (e) => e.child(line()).child(iconButton("close-half", glyph("x"), true, t, () => closeHalf(), `Close ${page.name}`)));
  }

  // Which page it is, and with a doc open the way back to all of them.
  name(t, page, reading, tight) {
    const el = h_flex().h(ROW).px(8).gap(7).flex_none().items_center().text_size(TEXT).font_medium().child(svg(page.icon).size(ICON).flex_none()).when(!(reading && tight), (e) => e.child(page.name));
    return !reading ? el.id("page-name").text_color(t.foreground)
      : lit(t, "to-docs", el).text_color(t.muted).cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click(() => this.press("home")).accessibility_label("All docs").map(tipOn(t, "to-docs", "All docs"));
  }

  // The open docs. They all shrink alike, the one being read too, so going to another changes no width, and then the row goes
  // sideways (tab-strip.js) with the one being read in view.
  docs(t, open, cx) {
    const { strip, room } = this, sizes = { least: LEAST, gap: GAP }, at = open.findIndex((doc) => doc.on), button = MORE + textPx(`${open.length} of ${open.length}`, TEXT), alone = open.length === 1, cap = this.width >= 900 ? 336 : 232;
    const fits = !room || open.length <= evenly(room, sizes).whole, listed = !fits && room - button >= ALONE, { whole, each } = fits ? { whole: open.length, each: null } : evenly(listed ? room - button : room, sizes);
    strip.lay({ all: open.length, whole, pitch: fits ? 0 : each + GAP });
    if (at >= 0) strip.keep(open[at].key, at, cx);
    const go = (command, doc) => { this.press(`${command}=${doc.key}`); strip.pressed(); };
    // The count of all of them turns red while one out of view needs you, and lists those first.
    const needing = open.filter((doc) => !doc.on && doc.asks), away = needing.some((doc) => !strip.shows(open.indexOf(doc)));
    if (!this.list.open) this.listFirst = needing.map((doc) => doc.key); // As it opened, so no row moves under the pointer.
    const inList = [true, false].flatMap((first) => open.filter((doc) => this.listFirst.includes(doc.key) === first));
    const tabOf = (doc, i) => lit(t, `tab-${doc.key}`, h_flex(), { color: doc.on ? NO_FILL : t.hover }).h(ROW - 2).pl(10).pr(3).gap(6).items_center().cursor_pointer().text_size(TEXT).font_medium()
      .text_color(doc.on || doc.asks ? t.foreground : t.muted).when(doc.on, (e) => e.bg(t.selected)).when(doc.asks && !doc.on, (e) => e.bg(needsTint(t))).hover((s) => s.text_color(t.foreground))
      .when(alone, (e) => e.max_w_full().min_w(0)).when(!alone && !each, (e) => e.max_w(cap).min_w(LEAST)).when(Boolean(each), (e) => e.w(each).flex_none().justify_between().when(!strip.moving && !strip.shows(i), (e) => e.invisible()))
      .map(tipOn(t, `tab-${doc.key}`, doc.title))
      .on_click(() => go("open", doc)).on_mouse_down("left", () => { this.lastTab = doc.key; }).on_mouse_down("middle", () => go("close", doc))
      .child(div().min_w(0).truncate().child(doc.name))
      // Its end is one size: the dot, or else its ×. The open one's dot gives way to the × under the pointer, and a closed one's
      // doesn't, so a press meant to open what needs you never closes it, nor does the second press of two there.
      .child(doc.asks && !(doc.on && this.motion.has(`tab-${doc.key}`)) ? h_flex().size(20).flex_none().items_center().justify_center().child(rowMark(t, "blocked"))
        : lit(t, `close-${doc.key}`, div(), { radius: lookOf(t).corner - 3 }).size(20).flex_none().flex().items_center().justify_center().text_color(t.dim)
          .hover((s) => s.text_color(t.foreground)).on_mouse_down("left", (e) => { this.twice = e?.click_count > 1 && this.lastTab === doc.key; })
          .on_click((_e, cx) => { cx.stop_propagation(); if (!this.twice) go("close", doc); }).child(svg(`${OWN}/x.svg`).size(12)));
    return h_flex().id("tab-room").flex_1().min_w(0).gap(GAP).on_size_change((size, cx) => { this.room = size.width / (settings().zoom ?? 1); cx.notify(); })
      .on_scroll_wheel((e, cx) => { strip.wheel(e, cx, settings().zoom ?? 1); })
      .child(h_flex().id("open-docs").min_w(0).overflow_hidden().map((e) => (each ? e.flex_none().w(whole * (each + GAP) - GAP) : e.flex_1()))
        .child(strip.draw(() => (each ? strip.place(h_flex().id("open-strip")).flex_none() : h_flex().flex_1().min_w(0)).gap(GAP).children(open.map(tabOf)))))
      .when(listed, (e) => e.child(this.list.render(t, away ? h_flex().gap(6).items_center().child(rowMark(t, "blocked")).child(`${needing.length} of ${open.length}`) : String(open.length),
        inList.map((doc) => ({ id: `tab-list-${doc.key}`, label: doc.name, mark: doc.asks ? rowMark(t, "blocked") : null, checked: doc.on, action: () => this.press(`open=${doc.key}`) })),
        { width: 340, tip: [count(open.length, "open doc"), away && count(needing.length, "needs you", "need you")].filter(Boolean).join(", "), align: "right", tint: away ? needsTint(t) : null })));
  }

  // Each name is in its own font, and the list stays open, so one press after another compares them on the doc under it.
  font(t, family) {
    return this.fonts.render(t, svg(`${OWN}/chevron-down.svg`).size(ICON), FONTS.map((font, i) => ({ id: `font-${font.value}`, stays: true, checked: font.family === family, line: !i,
      label: div().relative().top(-(UP[font.value] ?? 0)).text_size(15).line_height("20px").font_family(font.family).child(font.label), action: () => this.press(`font=${font.value}`) })), { width: 190, tip: "Reading fonts", align: "right", icon: ARROW });
  }

  // Where the page is, and the other places it could be. In a space with no terminal there's only the one.
  place(t, split) {
    const at = shownPlace() ?? split, icon = (name) => svg(`${OWN}/${name}.svg`).size(ICON);
    return this.places.render(t, icon(PLACES[at][0]), Object.entries(PLACES).map(([place, [name, label]], i) => ({ id: `place-${place}`, label, lead: icon(name), checked: place === at, title: i === 0 ? "Where pages open" : null, action: () => this.press(`move=${place}`) })), { width: 210, tip: "Where pages open", align: "right", icon: true });
  }
}
