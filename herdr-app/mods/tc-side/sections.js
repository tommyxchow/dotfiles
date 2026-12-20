// The sections under the agents: Pipeline, with work on its way out (pipeline.js), and Finished, with
// the last few sessions that ended. Neither needs HQ: with none running, Finished has the sessions
// this sidebar saw end. A section isn't drawn with nothing in it.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { readTextFile, settings, terminals, watchFolder } from "herdr";
import * as fs from "fs/promises";
import { SHOWN, archived, endedSessions, finishedList, outcome, shortDay } from "./asks.js";
import { CHROME, GAP, HEADING_BOTTOM, HEADING_TOP, INDENT_PX, RETRY_MS, SIDES_PX, TICK_MS, firstFew, goTo, heading, hqDir, line, loading, nameOf, railCell } from "./parts.js";
import { Pipeline, bare, spelled, stagesOf, stateOf, wordsOf } from "./pipeline.js";
import { hoverCard } from "./shared/hover-card.js";
import { figures } from "./shared/figures.js";
import { twoLines } from "./shared/lines.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { SHELLS_ONLY, shownStatus } from "./shared/waiting.js";

// What a pipeline row's name keeps: about nine letters. Where its state's words would leave less,
// they shorten to the pull request's number, or go, since the icon and the tooltip say the rest.
const NAME_PX = 70;
// A stage's dot on the hover card, and the width each stage takes: five fill the card's 312px.
const DOT = 8, STAGE_PX = 62;
// The space over a section's line, which its measured height leaves out.
const RULE_TOP = 10;
const TITLES = { pipeline: "Pipeline", finished: "Finished" };

// A session's last words, not Claude Code's count of the commands it left running.
const sayOf = (k) => { const msg = typeof k.report === "string" ? k.report : k.report?.msg; return msg && !SHELLS_ONLY.test(msg) ? msg : null; };

function stored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

export class Sections {
  constructor(cx, persist) {
    this.reports = [];
    this.said = new Map(); // A saved report's file name -> its outcome, since reports don't change.
    this.missing = new Map();
    this.laid = []; // What the last draw put in the list, in order: { id, section, margin, heading }.
    this.heights = new Map(); // A row's id -> how tall it was laid out.
    this.kept = ""; // What the last draw kept at the bottom edge, to tell when that changes.
    this.pipeline = new Pipeline(cx, persist, nameOf);
    if (!persist) return;
    this.track(cx);
    cx.timer.every(TICK_MS, (cx) => this.track(cx));
    cx.spawn((cx) => this.watch(cx));
  }

  ended() { return stored("sessions", { live: {}, ended: [] }); }

  // Two windows share the store, so each look starts from what it says now.
  track(cx) {
    // While Herdr starts, or has lost this computer's terminals, every session would look ended.
    if (loading()) return;
    const before = this.ended(), after = endedSessions(before, terminals(), Date.now(), this.missing, (k) => ({ name: nameOf(k), say: sayOf(k), status: shownStatus(k) }));
    if (after === before) return;
    localStorage.setItem("sessions", JSON.stringify(after));
    if (after.ended[0] !== before.ended[0]) cx.notify();
  }

  async load(cx) {
    const files = await fs.readdir(`${hqDir()}/closes-archive`).catch(() => []);
    // Only as many as could be shown, since each is read.
    const reports = await Promise.all(archived(files).slice(0, SHOWN).map(async (report) => {
      if (!this.said.has(report.file)) this.said.set(report.file, await readTextFile(`${hqDir()}/closes-archive/${report.file}`).then((text) => outcome(text ?? ""), () => null));
      return { ...report, say: this.said.get(report.file) };
    }));
    if (JSON.stringify(reports) === JSON.stringify(this.reports)) return;
    this.reports = reports;
    cx.notify();
  }

  // Watching starts again before each load, so a save during one isn't missed.
  async watch(cx) {
    for (;;) {
      try {
        let next = watchFolder(hqDir());
        next.catch(() => {});
        // What was there already, or was saved while nothing watched, like a first HQ's report.
        await this.load(cx);
        for (;;) {
          await next;
          next = watchFolder(hqDir());
          next.catch(() => {});
          await cx.sleep(150); // A save is often a few writes.
          await this.load(cx);
        }
      } catch { await cx.sleep(RETRY_MS); }
    }
  }

  // What the folded sidebar keeps of the sections, under the agents' icons: the worst of the pipeline
  // while it's one to act on or wait for. Finished has nothing there, since nothing in it waits on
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
    const says = row.state === "lines" ? h_flex().gap(4).children([count(row.added, t.ansi2), count(row.removed, t.ansi1)]) : fits ? words : short;
    const el = h_flex().id(`work-${row.id}`).h(ROW).px(8).gap(GAP).flex_none().items_center().rounded(RADIUS).cursor_pointer()
      .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)).on_click((_e, cx) => { if (row.url) cx.open_url(row.url); else goTo(row.address); })
      .child(svg(icon).size(ICON).flex_none().text_color(t[color]))
      .child(div().flex_1().min_w(0).truncate().child(row.name))
      .when(Boolean(says), (el) => el.child(div().flex_none().text_color(loud ? t.ansi9 : t.dim).child(says)));
    return div().id(`work-row-${row.id}`).flex_none().child(hoverCard(`work-${row.id}`, t, el, this.workCard(t, row), { beside: true }));
  }

  // All that one row stands for: whose work it is, what it's called, each state it is in, and how far
  // along the first of them, the one its row shows, has come.
  workCard(t, row) {
    return v_flex().gap(8).child(v_flex().child(div().font_semibold().child(row.name)).when(Boolean(row.title) && bare(row.title) !== row.name, (el) => el.child(div().text_color(t.muted).child(row.title))))
      .child(v_flex().gap(4).children([row, ...row.also].map((one) => { const { icon, color } = stateOf(one.state); return h_flex().gap(GAP).items_center().child(svg(icon).size(ICON).flex_none().text_color(t[color])).child(div().flex_1().min_w(0).child(spelled(one))); })))
      .child(this.stages(t, row));
  }

  // A dot for each stage, joined by a line, filled as far as the work has come. The one it's at takes
  // its state's color, as its icon does.
  stages(t, row) {
    const all = stagesOf(row), color = t[stateOf(row.state).color];
    return h_flex().id(`stages-${row.id}`).pt(4).children(all.map(({ name, at }, i) => v_flex().w(STAGE_PX).flex_none().gap(4)
      .child(h_flex().h(DOT).items_center()
        .child(div().size(DOT).flex_none().rounded_full().when(at === "next", (dot) => dot.border_1().border_color(t.dim)).when(at !== "next", (dot) => dot.bg(at === "now" ? color : t.muted)))
        .when(i < all.length - 1, (el) => el.child(div().flex_1().h(1).bg(all[i + 1].at === "next" ? t.border : t.muted))))
      .child(div().text_color(at === "now" ? t.foreground : t.dim).child(name))));
  }

  rows(t, width) {
    this.laid = [];
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX;
    const finished = finishedList(this.reports, this.ended().ended, now);
    return [
      ...this.inPipeline(t, width),
      ...this.section(t, "finished", finished.length > 0, finished.length, () => finished.map((f) => this.lay("finished", `finished ${f.name} ${f.at}`, this.finished(t, f, now, room)))),
    ];
  }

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
  heading(t, id, count, closed, onClick) {
    const worst = id === "pipeline" && closed && this.worst();
    return heading(t, id, TITLES[id], { count, closed, onClick, end: [worst && svg(worst.icon).size(ICON).text_color(t[worst.color])] });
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
    const counts = { pipeline: this.pipeline.rows().length, finished: finishedList(this.reports, this.ended().ended, Date.now()).length };
    return v_flex().id("sections-below").flex_none().px(8).border_t(1).border_color(t.border)
      .children(headings.map((id) => this.heading(t, id, counts[id], true, (cx) => { localStorage.setItem(`${id}.folded`, "false"); this.reveal = id; cx.notify(); })));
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

  // As tall as its words, since they no longer change.
  finished(t, f, now, room) {
    const { first, rest, cut } = twoLines(f.say ?? "", TEXT, room);
    // A check only for one that was done: one closed in the middle says so.
    const left = { working: "Closed while it was working", blocked: "Closed while it waited on you", unseen: "Ended while Herdr was closed" }[f.cut];
    return v_flex().id(`finished-${f.name}-${f.at}`).px(8).pt(7).pb(8).gap(1).flex_none().when(cut, (el) => el.tooltip(f.say))
      .child(h_flex().h(20).gap(GAP).items_center()
        .child(h_flex().id(`end-${f.name}-${f.at}`).w(ICON).flex_none().justify_center().when(Boolean(left), (el) => el.tooltip(left))
          .child(svg(`${CHROME}/${left ? "minus" : "check"}.svg`).size(ICON).text_color(left ? t.dim : t.ansi2)))
        .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(f.name))
        .child(div().flex_none().text_color(t.dim).child(shortDay(f.at, now))))
      .when(Boolean(first), (el) => el.child(v_flex().pl(INDENT_PX).text_color(t.dim).child(line(first)).when(Boolean(rest), (e) => e.child(line(rest)))));
  }
}
