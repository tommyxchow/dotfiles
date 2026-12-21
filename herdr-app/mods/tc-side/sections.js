// The sections under the agents: Pipeline, with work on its way out (pipeline.js), and Activity, with
// the newest of what shipped, got decided, went wrong or is ready to read. Neither needs HQ: any
// session's closing message is in the activity log (shared/activity.js), and the Docs page has all of
// it. A section isn't drawn with nothing in it.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { run, settings, terminals } from "herdr";
import { shortDay } from "./asks.js";
import { GAP, HEADING_BOTTOM, HEADING_TOP, INDENT_PX, SIDES_PX, firstFew, goTo, heading, line, nameOf, railCell } from "./parts.js";
import { Pipeline, spelled, stagesOf, stateOf, wordsOf } from "./pipeline.js";
import { dayOf } from "./shared/activity.js";
import { ActivityLog, ChatCopy, actions, credit, kindIcon, linkTo, linksOf, paragraphs, whose } from "./shared/activity-view.js";
import { HoverCards } from "./shared/hover-card.js";
import { greenText } from "./shared/status.js";
import { figures } from "./shared/figures.js";
import { textPx, twoLines } from "./shared/lines.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { bare } from "./shared/titles.js";

// What a pipeline row's name keeps: about nine letters. Where its state's words would leave less,
// they shorten to the pull request's number, or go, since the icon and the tooltip say the rest.
const NAME_PX = 70;
// A stage's dot on the hover card, and the width each stage takes: five fill the card's 312px.
const DOT = 8, STAGE_PX = 62;
// The space over a section's line, which its measured height leaves out.
const RULE_TOP = 10;
const TITLES = { pipeline: "Pipeline", activity: "Activity" };
// About what a few hours bring: a full day here is 20 to 40, which is the Docs page's to show.
const SHOWN = 8;
const SEE_ALL = "See all";
// From this much room on, a long name is cut to keep the time.
const NAME_AND_TIME = 160;
// Room for the report, a commit and a doc on one line beside the copy button.
const CARD = 360;
// A week, so Monday still has Friday's.
const DAYS = 7;

export class Sections {
  constructor(cx, persist) {
    this.log = new ActivityLog(DAYS);
    this.copy = new ChatCopy();
    this.cards = new HoverCards();
    this.laid = []; // What the last draw put in the list, in order: { id, section, margin, heading }.
    this.heights = new Map(); // A row's id -> how tall it was laid out.
    this.kept = ""; // What the last draw kept at the bottom edge, to tell when that changes.
    this.pipeline = new Pipeline(cx, persist, nameOf);
    if (!persist) return;
    cx.spawn((cx) => this.log.watch(cx));
  }

  // What the folded sidebar keeps of the sections, under the agents' icons: the worst of the pipeline
  // while it's one to act on or wait for. Activity has nothing there, since nothing in it waits on
  // anyone. `open` unfolds the sidebar at a section.
  rail(t, open) {
    const rows = this.pipeline.rows().filter((row) => stateOf(row.state).folded), worst = this.worst();
    if (!worst) return null;
    return v_flex().flex_none().items_center().child(div().w(20).h(1).my(6).bg(t.border))
      .child(railCell(t, "pipeline-mark", `${TITLES.pipeline}: ${firstFew(rows.map((row) => `${row.name} ${wordsOf(row)}`))}`, (cx) => { localStorage.setItem("pipeline.folded", "false"); open("pipeline", cx); }, svg(worst.icon).size(ICON).text_color(t[worst.color])));
  }

  // Each section's rows are drawn through here, which notes what they are and how tall they come
  // out, so `bottom` knows which headings are below the edge and the list can scroll to one.
  lay(section, id, el, { margin = 0, heading = false } = {}) {
    this.laid.push({ section, id, margin, heading });
    return el.on_size_change((size, cx) => {
      this.heights.set(id, size.height / (settings().zoom ?? 1));
      this.moved(cx);
    });
  }

  inPipeline(t, width) {
    const rows = this.pipeline.rows();
    return this.section(t, "pipeline", rows.length > 0, rows.length, () => rows.map((row) => this.lay("pipeline", row.id, this.work(t, row, width - SIDES_PX - INDENT_PX))));
  }

  // A click opens the run or the pull request on GitHub, or the session while it's only here.
  work(t, row, room) {
    const { icon, color, loud } = stateOf(row.state), words = wordsOf(row), fits = !twoLines(words, TEXT, room - GAP - NAME_PX).rest;
    const short = row.number ? `#${row.number}` : row.count ? String(row.count) : "", count = (text, of) => Boolean(text) && div().text_color(of).child(figures(text, TEXT));
    const says = row.state === "lines" ? h_flex().gap(4).children([count(row.added, greenText(t)), count(row.removed, t.ansi1)].filter(Boolean)) : fits ? words : short;
    const el = h_flex().id(`work-${row.id}`).h(ROW).px(8).gap(GAP).flex_none().items_center().rounded(RADIUS).cursor_pointer()
      .map(lights(t, `work-${row.id}`)).on_click((_e, cx) => { if (row.url) cx.open_url(row.url); else goTo(row.address); })
      .child(svg(icon).size(ICON).flex_none().text_color(t[color]))
      .child(div().flex_1().min_w(0).truncate().child(row.name))
      .when(Boolean(says), (el) => el.child(div().flex_none().text_color(loud ? t.ansi9 : t.dim).child(says)));
    return div().id(`work-row-${row.id}`).flex_none().child(this.cards.card(`work-${row.id}`, t, el, this.workCard(t, row), { beside: true }));
  }

  // All that one row stands for: whose work it is, what it's called, each state it is in, and how far
  // along the first of them, the one its row shows, has come.
  workCard(t, row) {
    return v_flex().gap(8).child(v_flex().child(div().font_semibold().child(row.name)).when(Boolean(row.title) && bare(row.title).toLowerCase() !== row.name.toLowerCase(), (el) => el.child(div().text_color(t.muted).child(row.title))))
      .child(v_flex().gap(4).children([row, ...row.also].map((one) => { const { icon, color } = stateOf(one.state); return h_flex().gap(GAP).items_center().child(svg(icon).size(ICON).flex_none().text_color(t[color])).child(div().flex_1().min_w(0).child(spelled(one))); })))
      .child(this.stages(t, row));
  }

  // A dot for each stage, joined by a line, filled as far as the work has come. The one it's at takes
  // its state's color, as its icon does, or the text's where that is the gray of the ones it passed.
  stages(t, row) {
    const all = stagesOf(row), its = stateOf(row.state).color, color = its === "muted" ? t.foreground : t[its];
    return h_flex().id(`stages-${row.id}`).pt(4).children(all.map(({ name, at }, i) => v_flex().w(STAGE_PX).flex_none().gap(4)
      .child(h_flex().h(DOT).items_center()
        .child(div().size(DOT).flex_none().rounded_full().when(at === "next", (dot) => dot.border_1().border_color(t.dim)).when(at !== "next", (dot) => dot.bg(at === "now" ? color : t.muted)))
        .when(i < all.length - 1, (el) => el.child(div().flex_1().h(1).bg(all[i + 1].at === "next" ? t.border : t.muted))))
      .child(div().text_color(at === "now" ? t.foreground : t.dim).child(name))));
  }

  rows(t, width) {
    this.laid = [];
    return [...this.inPipeline(t, width), ...this.inActivity(t, width)];
  }

  inActivity(t, width) {
    const now = Date.now(), { entries } = this.log, room = width - SIDES_PX - INDENT_PX;
    // The newest terminal of a name, since a session started again keeps it.
    const live = new Map(terminals().filter((k) => k.state === "live" && k.program?.agent).sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0)).map((k) => [nameOf(k), k.address]));
    this.width = width;
    return this.section(t, "activity", entries.length > 0, this.today(), () => entries.slice(0, SHOWN).map((entry) => this.lay("activity", `activity-row-${entry.id}`, this.entry(t, entry, now, room, live.get(entry.by)))));
  }
  today() { const day = dayOf(Date.now()); return this.log.entries.filter((entry) => dayOf(entry.at) === day).length; }

  // A heading under a line the sidebar's full width, that folds its rows.
  section(t, id, any, count, rows) {
    if (!any) return [];
    const key = `${id}.folded`, folded = localStorage.getItem(key) === "true";
    const line = div().id(`rule-${id}`).flex_none().h(1).mx(-8).mt(RULE_TOP).bg(t.border);
    return [
      this.lay(id, `rule ${id}`, line, { margin: RULE_TOP }),
      this.lay(id, `heading ${id}`, this.heading(t, id, count, folded, (cx) => { localStorage.setItem(key, String(!folded)); cx.notify(); }).mt(HEADING_TOP).mb(HEADING_BOTTOM), { margin: HEADING_TOP + HEADING_BOTTOM, heading: true }),
      ...(folded ? [] : rows()),
    ];
  }

  // `closed`: its rows aren't in sight, so Pipeline says its worst state, where the folded
  // sidebar would too.
  heading(t, id, count, closed, onClick, kept = false) {
    const worst = id === "pipeline" && closed && this.worst();
    if (id !== "activity") return heading(t, id, TITLES[id], { count, closed, onClick, kept, end: [worst && svg(worst.icon).size(ICON).text_color(t[worst.color])] });
    // Its rows can be older than its count, so the count says what it's of, where there's room.
    const says = `${!closed && count > SHOWN ? `${SHOWN} of ${count}` : count} today`, whole = textPx(`${TITLES[id]} ${says} ${SEE_ALL}`, TEXT) + 2 * GAP <= this.width - SIDES_PX;
    return heading(t, id, TITLES[id], { count: whole ? 0 : count, closed, onClick, kept, extra: whole && count > 0 && div().id("activity-today").font_normal().child(figures(says, TEXT)), end: [!closed && this.seeAll(t)] });
  }

  seeAll(t) {
    return h_flex().id("activity-all").h(ROW - 4).px(6).mx(-6).flex_none().items_center().rounded(RADIUS).cursor_pointer().font_normal().text_color(t.muted)
      .map(lights(t, "activity-all", { color: t.selected })).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); run("tc-docs.activity"); }).child(SEE_ALL);
  }

  worst() { const state = this.pipeline.rows().map((row) => stateOf(row.state)).find((s) => s.folded); return state ?? null; }

  // ---- a short window

  // What stays at the list's bottom edge: each heading that is below it, so a section never goes
  // unseen. `above` is how tall the agents are and `room` the list with what is kept under it, so
  // what's kept never changes the answer.
  below(scroll, above, room) {
    if (above === undefined || !room) return [];
    // A pixel of give, since sizes come back rounded at a zoom like 110%.
    const end = scroll.offset().y + room + 1, headings = [];
    let at = above;
    const placed = this.laid.map((row) => ({ ...row, end: (at += (this.heights.get(row.id) ?? ROW) + row.margin) }));
    for (const row of placed.filter((one) => one.heading).reverse()) {
      if (row.end <= end - headings.length * ROW) break;
      headings.unshift(row.section);
    }
    return headings;
  }

  // Draws it, and takes room from the list rather than covering its last rows.
  bottom(t, scroll, above, room) {
    const headings = this.below(scroll, above, room);
    this.look = { scroll, above, room };
    this.kept = headings.join("|");
    if (!headings.length) return null;
    const counts = { pipeline: this.pipeline.rows().length, activity: this.today() };
    return v_flex().id("sections-below").flex_none().px(8).border_t(1).border_color(t.border)
      .children(headings.map((id) => this.heading(t, id, counts[id], true, (cx) => { localStorage.setItem(`${id}.folded`, "false"); this.reveal = id; cx.notify(); }, true)));
  }

  // Redraws only when what is kept there changes, not on every wheel step.
  moved(cx) {
    if (this.look && this.below(this.look.scroll, this.look.above, this.look.room).join("|") !== this.kept) cx.notify();
  }

  // Scrolls to the section asked for by `reveal`: to its end and then back to its heading, so one
  // taller than the list starts at its top. `first` is how many of the list's children come before
  // the sections.
  scrollTo(scroll, first, cx) {
    const want = this.reveal;
    this.reveal = null;
    if (!want) return;
    const end = this.laid.findLastIndex((row) => row.section === want);
    if (end < 0) return;
    scroll.scroll_to_item(end + first);
    // A request runs after layout, and only the last one made before it.
    cx.timer.after(50, (cx) => { scroll.scroll_to_item(this.laid.findIndex((row) => row.heading && row.section === want) + first); cx.notify(); });
  }

  // What happened, then whose it was and when, as an Inbox row has them. On a narrow sidebar that can't fit
  // both the time goes, since the card has it. As tall as its words, since they no longer change. A click opens it on the Docs page, and one on
  // the name goes to the session while it's live.
  entry(t, entry, now, room, address) {
    const { first, rest } = twoLines(entry.title, TEXT, room), name = whose(entry), id = `activity-${entry.id}`, at = shortDay(entry.at, now), both = room >= NAME_AND_TIME || textPx(`${name}${at}`, TEXT) + GAP <= room;
    const row = v_flex().id(id).px(8).pt(6).pb(7).gap(1).rounded(RADIUS).cursor_pointer().map(lights(t, id)).on_click(() => run(`tc-docs.activity=${entry.id}`))
      .child(h_flex().gap(GAP).items_center().child(kindIcon(t, entry.kind)).child(line(first).flex_1().min_w(0)))
      .when(Boolean(rest), (el) => el.child(line(rest).ml(INDENT_PX)))
      .child(h_flex().pl(INDENT_PX).gap(GAP).text_color(t.dim).child(h_flex().flex_1().min_w(0).when(Boolean(name), (el) => el.child(line(name).id(`${id}-by`).min_w(0)
        .when(Boolean(address), (by) => by.hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); goTo(address); })))))
        .when(both || !name, (el) => el.child(line(at).flex_none())));
    return div().id(`activity-row-${entry.id}`).flex_none().child(this.cards.card(id, t, row, this.entryCard(t, entry, now), { beside: true, width: CARD }));
  }

  entryCard(t, entry, now) {
    const id = `card-${entry.id}`, report = entry.report && linkTo(t, `${id}-report`, "Open the report", "Open it in Docs", () => run(`tc-docs.report=${entry.id}`)).flex_none();
    return v_flex().gap(8).child(v_flex().child(div().font_semibold().child(entry.title)).child(div().text_color(t.dim).child(credit(entry, now))))
      .children(paragraphs(entry).map((words) => div().text_color(t.muted).child(words)))
      .child(actions([report, ...linksOf(t, id, entry)].filter(Boolean), this.copy.button(t, `${id}-copy`, entry)));
  }
}
