// Home: one page for what needs you, what your agents are on and how the day went, with a tab for each part. It
// opens from the sidebar's row, which is this mod too, and works with one session as it does under HQ.
//
// To change it: SECTIONS is what the Home tab shows and in which order, TABS the strip, and style.js every size and
// color. What the agents are doing comes from the sidebar (shared/home-data.js), so both say the same.

import { View, div, svg } from "gpui-kit";
import { ScrollHandle, h_flex, v_flex } from "gpui-base";
import { checking, nextCommand, props, settings, shared, theme, window } from "herdr";
import { agents } from "./cards.js";
import { HomeData, setBudget } from "./data.js";
import { Looks } from "./looks.js";
import { needs, headlineOf } from "./needs.js";
import { PLACES, canOpen, nameHome, oneHome, openAt, openHome, shownHome, toggleHome, usual, wanted } from "./open.js";
import { leaves } from "./parts.js";
import { pipeline } from "./pipeline.js";
import { commits, today, usage } from "./side.js";
import { SECTION, STRIP, WASH, barred, layoutOf } from "./style.js";
import { budgetIn } from "./usage.js";
import { openActivity, openList } from "./shared/docs-open.js";
import { NEEDS, STALE_MS, WORK } from "./shared/home-data.js";
import { afterScroll, fadeEdges, fades } from "./shared/fade.js";
import { ICON, RADIUS, RAIL_W, ROW, TEXT, dress } from "./shared/look.js";
import { HoverCards } from "./shared/hover-card.js";
import { DRIFT, Motion, NO_FILL, lit } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { needsHue, wash } from "./shared/wash.js";

// The Home tab's sections, in order. Each is drawn with (theme, view, cx) and is null with nothing to show. `main` is
// the wide column and `side` the one beside it. On a narrower page that one comes after it, as the two of `halves` while
// both fit, which are about as tall as each other.
const SECTIONS = { main: [needs, agents, pipeline], side: [today, commits, usage], halves: [[today, usage], [commits]] };
// The strip. A tab with `go` opens a page of its own, and says so with an arrow.
const TABS = [
  { id: "home", name: "Home" },
  { id: "agents", name: "Agents", draw: (t, view, cx) => agents(t, view, cx, true) },
  { id: "pipeline", name: "Pipeline", draw: (t, view, cx) => pipeline(t, view, cx, true) },
  { id: "docs", name: "Docs", go: () => openList() },
  { id: "activity", name: "Activity", go: () => openActivity() },
];
const VIEW = "view", viewOf = (id) => (TABS.some((tab) => tab.id === id && !tab.go) ? id : "home");
const TICK_MS = 1000;
// How long the sidebar gets to share after the page comes on screen, which it does within a second, before what it
// last said counts as old.
const AWAKE_MS = 3000;

export default class Home extends View {
  init(_props, cx) {
    this.row = props()?.part === "row";
    this.motion = new Motion();
    this.width = 0; this.height = 0;
    if (!this.row) {
      this.data = new HomeData(); this.looks = new Looks(); this.cards = new HoverCards();
      this.view = viewOf(localStorage.getItem(VIEW));
      this.taken = 0; this.allNeeds = false;
      this.scrolls = new Map(TABS.filter((tab) => !tab.go).map((tab) => [tab.id, ScrollHandle.new()]));
    }
    if (checking()) return;
    // The row acts on commands, since the page may not be open. With the sidebar hidden there is no row, so the
    // command palette opens a tab by itself (mod.json), and a page that finds one here already gives way to it.
    cx.spawn(async (cx) => {
      for (;;) {
        const command = String(await nextCommand()).replace(/^tc-home\./, "");
        if (this.row) this.command(command);
        cx.notify();
      }
    });
    if (this.row) { cx.timer.every(TICK_MS, () => { if (window()?.visible) nameHome(); }); return; }
    cx.spawn((cx) => this.data.log.watch(cx));
    this.awake = this.ticked = Date.now();
    cx.spawn(async (cx) => { for (let i = 0; i < 20 && !oneHome(); i++) await cx.sleep(50); });
    cx.timer.every(TICK_MS, (cx) => {
      if (!window()?.visible || !shownHome()) return;
      this.look();
      this.data.tick(cx);
      this.looks.tick(cx);
      // Times to go and the day's strip move on by the minute.
      const minute = Math.floor(Date.now() / 60_000);
      if (minute !== this.minute || this.edges() !== this.fadesDrawn || this.isStale() !== this.staleDrawn) { this.minute = minute; cx.notify(); }
    });
  }

  command(command) {
    const [, words] = /^budget=(.*)$/.exec(command) ?? [], budget = words === undefined ? null : budgetIn(words);
    if (command === "open") openHome();
    else if (TABS.some((tab) => tab.id === command)) { const tab = TABS.find(({ id }) => id === command); if (tab.go) tab.go(); else openHome(tab.id); }
    else if (/^place=/.test(command) && command.slice(6) in PLACES) { if (canOpen(command.slice(6))) openAt(command.slice(6)); }
    else if (budget !== null) setBudget(budget);
    else if (words !== undefined) console.log(`tc-home: a week's budget is a number of dollars, like budget=250, and not "${words}"`);
  }

  show(id) { this.view = viewOf(id); this.cards.reset(); localStorage.setItem(VIEW, this.view); }

  // ---- the sidebar's row

  sidebarRow(t) {
    const narrow = this.width > 0 && this.width < 160, here = shownHome() !== null, glyph = svg("mods/tc-home/house.svg").size(ICON).flex_none();
    this.motion.tipsWithin = this.width;
    if (narrow) this.over = false; // Folding under the pointer says nothing about it leaving.
    const row = lit(t, "home-row", h_flex(), { color: here ? NO_FILL : t.hover }).h(ROW).items_center().cursor_pointer().text_size(TEXT)
      .text_color(here ? t.foreground : t.muted).when(here, (e) => e.bg(t.selected)).hover((s) => s.text_color(t.foreground))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation()).on_click(() => toggleHome());
    // Under the pointer the three places it can go, as on the Docs row. The bright one is where a click on the row opens it.
    const places = () => h_flex().flex_none().mr(-6).children(Object.entries(PLACES).map(([place, [name, tip]]) => {
      const can = canOpen(place), first = can && place === usual(), id = `home-${place}`;
      return (can ? lit(t, id, div(), { radius: RADIUS - 2, color: t.border, press: t.hover }) : div().id(id)).size(24).flex_none().flex().items_center().justify_center()
        .text_color(can ? (first ? t.foreground : t.muted) : barred(t)).when(can, (e) => e.cursor_pointer().hover((s) => s.text_color(t.foreground)))
        .map(tipOn(t, id, can ? (first ? `${tip} (last used)` : tip) : "No terminal here")).on_click((_e, cx) => { cx.stop_propagation(); if (can) openAt(place); cx.notify(); }).child(svg(`mods/tc-docs/${name}.svg`).size(ICON));
    }));
    return h_flex().id("home-row-part").size_full().items_start().pt(2).px(narrow ? 0 : 8).when(narrow, (e) => e.justify_center())
      .on_size_change((size, cx) => { this.width = size.width / (settings().zoom ?? 1); cx.notify(); })
      .child(narrow ? row.w(RAIL_W).justify_center().map(tipOn(t, "home-row-part", "Home")).child(glyph)
        : row.flex_1().min_w(0).px(8).gap(8).child(glyph).child(div().flex_1().min_w(0).truncate().child("Home"))
          .on_hover((over, cx) => { this.over = over; cx.notify(); }).when(Boolean(this.over), (e) => e.child(places())));
  }

  // ---- the page

  // Notes that the page is on screen, and since when: its timer skips while it isn't, and it can be drawn meanwhile.
  look(now = Date.now()) {
    if (!window()?.visible || !shownHome()) return;
    if (now - this.ticked > AWAKE_MS) { this.awake = now; this.cards?.reset(); } // The pointer left while it was away.
    this.ticked = now;
  }
  // What the sidebar shared, or { stale } when it plainly stopped. Just back on screen, the last of it stays up until the
  // sidebar has had its moment to say it again.
  fresh(key, now = Date.now()) {
    const it = shared(key) ?? null;
    return (it && now - it.at < STALE_MS) || now - this.awake < AWAKE_MS ? it : { stale: true, items: [], agents: [], loose: [] };
  }
  isStale() { return [NEEDS, WORK].some((key) => this.fresh(key)?.stale); }
  edges() { return fadeEdges(this.scrolls.get(this.view)); }

  strip(t, left) {
    return h_flex().id("home-tabs").h(STRIP).px(12).gap(4).flex_none().items_center().border_b(1).border_color(t.border)
      .children(TABS.map(({ id, name, go }) => {
        const on = this.view === id;
        return lit(t, `tab-${id}`, h_flex(), { color: on ? NO_FILL : t.hover }).h(ROW).px(10).gap(4).flex_none().items_center().cursor_pointer().text_size(TEXT).font_medium()
          .text_color(on ? t.foreground : t.muted).when(on, (e) => e.bg(t.selected)).hover((s) => s.text_color(t.foreground))
          .when(Boolean(go), (e) => e.map(tipOn(t, `tab-${id}`, `Open ${name}`))).on_click((_e, cx) => { if (go) go(); else this.show(id); cx.notify(); })
          .child(name).when(Boolean(go), (e) => e.child(leaves(t)));
      }));
  }

  body(t, view, cx) {
    const { at } = view, tab = TABS.find(({ id }) => id === this.view), draw = (sections) => sections.map((part) => part(t, view, cx)).filter(Boolean);
    if (tab.draw) { const whole = at.two ? at.main + at.gap + at.side : at.main; return v_flex().w(whole).child(tab.draw(t, { ...view, at: { ...at, main: whole } }, cx)); }
    const column = (parts, width) => v_flex().w(width).flex_none().gap(at.short ? 24 : SECTION).children(parts);
    const main = draw(SECTIONS.main), side = (at.abreast ? SECTIONS.halves : [SECTIONS.side]).map(draw).filter((parts) => parts.length).map((parts) => column(parts, at.side));
    if (at.two) return h_flex().items_start().gap(at.gap).child(column(main, at.main)).children(side.map((one) => one.pt(4)));
    return column([...main, ...(side.length ? [h_flex().items_start().gap(at.gap).children(side)] : [])], at.main);
  }

  render(cx) { return this.motion.drawing(cx, () => this.draw(cx)); }
  draw(cx) {
    const t = this.motion.on(theme(), cx);
    if (this.row) return this.sidebarRow(dress(t));
    const want = wanted(this.taken);
    if (want) { this.taken = want.at; this.show(want.view); }
    this.look();
    this.staleDrawn = this.isStale();
    const at = layoutOf(this.width, this.height), now = Date.now(), { data, motion } = this, tight = this.height > 0 && this.height < 200;
    this.looks.want([]); this.looks.cx = cx; // For this draw only.
    const view = { at, motion, looks: this.looks, needs: this.fresh(NEEDS, now), work: this.fresh(WORK, now), log: data.log, commits: data.commits, cards: this.cards, day: this.day, point: (day, cx) => { this.day = day; cx.notify(); }, windows: data.windows(now), budget: data.budget, spent: data.spent, show: (id) => this.show(id), allNeeds: this.allNeeds, showAll: (on) => { this.allNeeds = on; motion.forget("needs"); } };
    const said = headlineOf(view.needs), tinted = this.view === "home" && (said.needs || said.clear);
    // Folding cards only makes sense where they were seen, and for ones known to be dealt with.
    if (this.view !== "home" || !view.needs || view.needs.stale) motion.forget("needs");
    const page = v_flex().id("home").size_full().relative().overflow_hidden().bg(t.background).text_size(TEXT).text_color(t.foreground)
      .on_size_change((size, cx) => { const zoom = settings().zoom ?? 1; this.width = size.width / zoom; this.height = size.height / zoom; cx.notify(); })
      .when(!tight, (e) => e.child(this.strip(t)));
    if (!this.width) return page; // Its size decides where everything goes, and is known a frame later.
    return page.child(div().relative().flex_1().min_h(0).w_full().child(div().id(`page-${this.view}`).size_full().overflow_y_scrollbar().mode("hover").track_scroll(this.scrolls.get(this.view))
      .on_scroll_wheel((_e, cx) => afterScroll(cx, (cx) => { if (this.edges() !== this.fadesDrawn) cx.notify(); }))
      .child(div().relative().w_full().flex_none()
        .children(tinted ? [true, false].map((red) => wash(needsHue(t, red), WASH).id(red ? "tint-red" : "tint-green").opacity(red === said.needs ? 1 : 0).transition("opacity", DRIFT)) : [])
        .child(div().pl(at.left).pt(at.top).pb(64).child(this.body(t, view, cx)))))
      .children(fades(t.background, this.fadesDrawn = this.edges())));
  }
}
