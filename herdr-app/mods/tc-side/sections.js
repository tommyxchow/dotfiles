// What comes under the agents: work on its way out that is no agent's here (pipeline.js, work.js), as rows of
// the same list, and Activity, with today's of what shipped, got decided, went wrong or is ready to read. Neither
// needs HQ: any session's closing message is in the activity log (shared/activity.js), and the Docs page has all
// of it. A section isn't drawn with nothing in it.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { run, settings, terminals } from "herdr";
import { shortDay } from "./asks.js";
import { GAP, GROUP_H, GROUP_TOP, HEADING_BOTTOM, HEADING_TOP, INDENT_PX, SIDES_PX, firstFew, goTo, heading, line, LINE_PX, nameOf, railCell } from "./parts.js";
import { Pipeline, spelled, stateOf, stepsFor, wordsOf } from "./pipeline.js";
import { Work, hueOf, linesOf } from "./work.js";
import { dayOf } from "./shared/activity.js";
import { ActivityLog, ChatCopy, actions, credit, kindIcon, linkTo, linksOf, paragraphs, whose } from "./shared/activity-view.js";
import { HoverCards } from "./shared/hover-card.js";
import { agentCard } from "./shared/agent-card.js";
import { stepBar } from "./shared/steps-view.js";
import { stateColor, stateMark } from "./shared/work-states.js";
import { figures } from "./shared/figures.js";
import { textPx } from "./shared/lines.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { lights } from "./shared/motion.js";
import { bare } from "./shared/titles.js";

// The space over a section's line, which its measured height leaves out.
const RULE_TOP = 10;
const TITLES = { activity: "Activity" };
// How many from before today a day with nothing yet shows, and how many of a session's earlier ones its card lists.
const BEFORE = 3, EARLIER = 6;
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
    this.work = new Work(this.pipeline, this.log, persist);
    if (!persist) return;
    cx.spawn((cx) => this.log.watch(cx));
  }

  // Work with no agent of its own here, as the Home page shows it (shared/home-data.js). After the agents' own, which
  // is what says whose is whose.
  forHome() {
    return (this.work.loose ?? []).map((row) => {
      const { loud, step } = stateOf(row.state);
      return { id: row.id, name: row.name, app: null, state: loud ? "wrong" : step === "ci" && row.state === "running" ? "waiting" : "idle", says: spelled(row), task: row.title && bare(row.title).toLowerCase() !== row.name.toLowerCase() ? bare(row.title) : null, steps: stepsFor(row), wrong: Boolean(loud), url: row.url ?? null, address: row.address ?? null };
    });
  }

  // What the folded sidebar keeps under the agents' icons: the worst of the work that is no agent's here,
  // while it's one to act on or wait for. An agent's own is its mark. `open` unfolds the sidebar.
  rail(t, open) {
    const rows = this.work.loose.filter((row) => stateOf(row.state).folded);
    if (!rows.length) return null;
    const { icon, loud } = stateOf(rows[0].state);
    return v_flex().flex_none().items_center().child(div().w(20).h(1).my(6).bg(t.border))
      .child(railCell(t, "pipeline-mark", firstFew(rows.map((row) => `${row.name} ${wordsOf(row)}`)), open, loud ? stateMark(t, "wrong") : svg(icon).size(ICON).text_color(hueOf(t, rows[0]))));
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

  // Work with no agent of its own here, like a pull request whose session has closed, after the agents. Drawn
  // once they are, since that's what says whose work is whose.
  loose(t, width) {
    const { loose } = this.work;
    // Under a heading, or it would read as part of the state above it.
    return loose.length ? [heading(t, "loose", "No agent on it", { count: loose.length }).mt(GROUP_TOP).h(GROUP_H), ...loose.map((row) => this.loosely(t, row, width - SIDES_PX - INDENT_PX))] : [];
  }

  // As an agent's row is: a mark, a name, what it says, and the six steps. A click opens the run or the pull
  // request on GitHub, or the session while it's only here.
  loosely(t, row, room) {
    const { icon, loud } = stateOf(row.state), said = loud ? stateColor(t, "wrong") : t.muted, steps = stepsFor(row);
    const el = v_flex().id(`work-${row.id}`).px(8).pt(7).pb(8).gap(1).rounded(RADIUS).cursor_pointer()
      .map(lights(t, `work-${row.id}`)).on_click((_e, cx) => { if (row.url) cx.open_url(row.url); else goTo(row.address); })
      .child(h_flex().h(20).gap(GAP).items_center().child(svg(icon).size(ICON).flex_none().text_color(hueOf(t, row))).child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(row.name))
        .child(h_flex().w(ICON).flex_none().justify_center().children([loud && stateMark(t, "wrong")].filter(Boolean))))
      .child(h_flex().h(LINE_PX).pl(INDENT_PX).gap(GAP).items_center().text_color(said).child(line(spelled(row)).flex_1().min_w(0))
        .when(room >= 130, (at) => at.child(stepBar(t, row.id, steps, loud ? said : t.foreground))));
    return div().id(`work-row-${row.id}`).flex_none().child(this.cards.card(`work-${row.id}`, t, el, () => this.workCard(t, row, steps), { beside: true }));
  }

  workCard(t, row, steps) {
    return agentCard(t, { id: row.id, name: row.name, task: row.title && bare(row.title).toLowerCase() !== row.name.toLowerCase() ? row.title : null, steps, now: stateOf(row.state).color === "muted" ? t.foreground : hueOf(t, row),
      work: linesOf(t, row) });
  }

  rows(t, width) {
    this.laid = [];
    return this.inActivity(t, width);
  }

  // All of today, a row for each session, so one that did ten things is one row that says so. Before today has
  // anything, the last few from before it.
  inActivity(t, width) {
    const now = Date.now(), { entries } = this.log, room = width - SIDES_PX - INDENT_PX, today = entries.filter((entry) => dayOf(entry.at) === dayOf(now));
    const groups = today.length ? [...Map.groupBy(today, (entry) => entry.by.toLowerCase() || entry.id).values()] : entries.slice(0, BEFORE).map((entry) => [entry]);
    // The newest terminal of a name, since a session started again keeps it.
    const live = new Map(terminals().filter((k) => k.state === "live" && k.program?.agent).sort((a, b) => (a.created_ms ?? 0) - (b.created_ms ?? 0)).map((k) => [nameOf(k), k.address]));
    this.width = width;
    return this.section(t, "activity", entries.length > 0, today.length, () => groups.map(([entry, ...more]) => this.lay("activity", `activity-row-${entry.id}`, this.entry(t, entry, more, now, room, live.get(entry.by)))));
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

  heading(t, id, count, closed, onClick, kept = false) {
    // Its count says what it's of, where there's room.
    const says = `${count} today`, whole = textPx(`${TITLES[id]} ${says} ${SEE_ALL}`, TEXT) + 2 * GAP <= this.width - SIDES_PX;
    return heading(t, id, TITLES[id], { label: t.muted, count: whole ? 0 : count, closed, onClick, kept, extra: whole && count > 0 && div().id("activity-today").font_normal().child(figures(says, TEXT)), end: [!closed && this.seeAll(t)] });
  }

  seeAll(t) {
    return h_flex().id("activity-all").h(ROW - 4).px(6).mx(-6).flex_none().items_center().rounded(RADIUS).cursor_pointer().font_normal().text_color(t.muted)
      .map(lights(t, "activity-all", { color: t.selected })).hover((s) => s.text_color(t.foreground))
      .on_click((_e, cx) => { cx.stop_propagation(); run("tc-docs.activity"); }).child(SEE_ALL);
  }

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
    const counts = { activity: this.today() };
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

  // What a session did last and how much more it did today, then whose it was and when. On a narrow sidebar
  // that can't fit both the time goes, since the card has it. A click opens it on the Docs page, and one on
  // the name goes to the session while it's live.
  entry(t, entry, more, now, room, address) {
    const name = whose(entry), id = `activity-${entry.id}`, at = shortDay(entry.at, now), both = room >= NAME_AND_TIME || textPx(`${name}${at}`, TEXT) + GAP <= room;
    const row = v_flex().id(id).px(8).pt(6).pb(7).gap(1).rounded(RADIUS).cursor_pointer().map(lights(t, id)).on_click(() => run(`tc-docs.activity=${entry.id}`))
      // A height of its own, or the digits' taller line would push the rows that have them apart.
      .child(h_flex().h(LINE_PX).gap(GAP).items_center().child(kindIcon(t, entry.kind)).child(line(entry.title).flex_1().min_w(0))
        .when(more.length > 0, (el) => el.child(div().id(`${id}-more`).flex_none().text_color(t.dim).child(figures(`+${more.length}`, TEXT)))))
      .child(h_flex().pl(INDENT_PX).gap(GAP).text_color(t.dim).child(h_flex().flex_1().min_w(0).when(Boolean(name), (el) => el.child(line(name).id(`${id}-by`).min_w(0)
        .when(Boolean(address), (by) => by.hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); goTo(address); })))))
        .when(both || !name, (el) => el.child(line(at).flex_none())));
    return div().id(`activity-row-${entry.id}`).flex_none().child(this.cards.card(id, t, row, () => this.entryCard(t, entry, more, now), { beside: true, width: CARD }));
  }

  entryCard(t, entry, more, now) {
    const id = `card-${entry.id}`, report = entry.report && linkTo(t, `${id}-report`, "Open the report", "Open it in Docs", () => run(`tc-docs.report=${entry.id}`)).flex_none();
    return v_flex().gap(8).child(v_flex().child(div().font_semibold().child(entry.title)).child(div().text_color(t.dim).child(credit(entry, now))))
      .children(paragraphs(entry).map((words) => div().text_color(t.muted).child(words)))
      .child(actions([report, ...linksOf(t, id, entry)].filter(Boolean), this.copy.button(t, `${id}-copy`, entry)))
      .when(more.length > 0, (el) => el.child(v_flex().pt(8).border_t(1).border_color(t.border).child(div().text_color(t.dim).child("Earlier today")).children(more.slice(0, EARLIER).map((one) => h_flex().id(`${id}-${one.id}`).gap(GAP).items_center().cursor_pointer().text_color(t.muted).hover((s) => s.text_color(t.foreground))
        .on_click(() => run(`tc-docs.activity=${one.id}`)).child(kindIcon(t, one.kind)).child(line(one.title).flex_1().min_w(0)).child(line(shortDay(one.at, now)).flex_none().text_color(t.dim))))
        .when(more.length > EARLIER, (list) => list.child(div().pl(INDENT_PX).text_color(t.dim).child(`and ${more.length - EARLIER} more in Activity`)))));
  }
}
