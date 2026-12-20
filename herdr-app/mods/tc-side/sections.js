// The sections under the agents: Inbox, with the questions waiting on the person, each
// answered in place, and the docs that need them otherwise; Pipeline, with work on its way out
// (pipeline.js); and Finished, with the last few sessions that ended. None needs HQ: with none running the questions are those in the docs
// live sessions wrote, and older docs are left to the Docs page, and the sessions are the ones this sidebar saw end. Inbox
// is always there, and says when nothing needs you; the other two aren't drawn with nothing in them.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, home, machines, readTextFile, run, settings, shared, terminals, watchFolder } from "herdr";
import * as fs from "fs/promises";
import { SHOWN, archived, endedSessions, finishedList, outcome, questionsOn, shortDay, unreadable } from "./asks.js";
import { Answering } from "./answering.js";
import { listedAgents, needingYou } from "./agents.js";
import { Pipeline, bare, loading, spelled, stagesOf, stateOf, wordsOf } from "./pipeline.js";
import { openList } from "./shared/docs-open.js";
import { hoverCard } from "./shared/hover-card.js";
import { asksNow, taskOf, NEEDS_DOCS } from "./shared/docs-page.js";
import { figures } from "./shared/figures.js";
import { textPx, twoLines } from "./shared/lines.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { ownTitle } from "./shared/titles.js";
import { SHELLS_ONLY, shownStatus } from "./shared/waiting.js";
import { needsHue, wash } from "./shared/wash.js";

// Often enough that an ended session shows within about 15 seconds; a look only compares lists.
const TICK_MS = 5000;
// No such folder yet, or too many watches: look again this often, like the Docs page does.
const RETRY_MS = 60_000;
// A row's text starts after its icon and its gap; its padding and the list's take 16 a side.
const GAP = 8, INDENT_PX = ICON + GAP, SIDES_PX = 32;
// A line of a row's words, as tall as an agent's status line.
const LINE_PX = 18;
// A choice's letter, in a column as wide as an icon so its words start where a row's would, and
// "Recommended" at the end of one, with a gap. Where the choice's name would wrap beside the tag,
// the tag leads its reason instead, so it never takes a line of its own.
const LETTER_PX = ICON, TAG_PX = textPx("Recommended", TEXT) + GAP;
// What a pipeline row's name keeps: about nine letters. Where its state's words would leave less,
// they shorten to the pull request's number, or go, since the icon and the tooltip say the rest.
const NAME_PX = 70;
// A stage's dot on the hover card, and the width each stage takes: five fill the card's 312px.
const DOT = 8, STAGE_PX = 62;
// The space around a section's line, its heading, and the first doc under the questions, which a
// row's measured height leaves out.
const RULE_TOP = 10, HEADING_TOP = 8, HEADING_BOTTOM = 2, APART = 6;
// The tint behind Inbox ends where an empty one does, so it never reaches the next section.
const TINT = HEADING_TOP + ROW + HEADING_BOTTOM + RULE_TOP;
// 18%: at the 8% the Docs homepage has over 170px, green over these 48 was lost on a dark sidebar.
const TINT_STRENGTH = "2e";
const CHROME = "mods/workspace-chrome";

const slash = (p) => p.replace(/\\/g, "/");
const userHome = () => slash(home());
const hqDir = () => `${userHome()}/.local/state/hq`;
// HQ's terminal while an agent runs in it. The label outlives the session, so a shell left
// behind in that terminal doesn't count.
const isHq = (k) => k.state === "live" && k.labels?.["tc.agent"] === "hq" && Boolean(k.program?.agent);
const hqTerminal = () => terminals().find((k) => isHq(k) && !k.address.includes("/"));
// A session's last words, not Claude Code's count of the commands it left running.
const sayOf = (k) => { const msg = typeof k.report === "string" ? k.report : k.report?.msg; return msg && !SHELLS_ONLY.test(msg) ? msg : null; };
const nameOf = (k) => k.name || k.labels?.["tc.agent"] || ownTitle(k.title, k.program, k.address);

function stored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

export class Sections {
  constructor(cx, persist) {
    this.questions = [];
    this.reports = [];
    this.said = new Map(); // A saved report's file name -> its outcome, since reports don't change.
    this.missing = new Map();
    this.laid = []; // What the last draw put in the list, in order: { id, section, margin, group }.
    this.heights = new Map(); // A row's id -> how tall it was laid out.
    this.kept = ""; // What the last draw kept at the bottom edge, to tell when that changes.
    this.answering = new Answering();
    this.pipeline = new Pipeline(cx, persist, nameOf);
    if (!persist) return;
    this.track(cx);
    cx.timer.every(TICK_MS, (cx) => { this.track(cx); this.answering.renew(); this.answering.link(this.answers().groups); });
    cx.spawn((cx) => this.watch(cx));
  }

  ended() { return stored("sessions", { live: {}, ended: [] }); }

  // Two windows share the store, so each look starts from what it says now.
  track(cx) {
    // While Herdr starts, or has lost this computer's terminals, every session would look ended.
    if (machines().some((m) => m.name === null && m.layout !== "ready")) return;
    const before = this.ended(), after = endedSessions(before, terminals(), Date.now(), this.missing, (k) => ({ name: nameOf(k), say: sayOf(k), status: shownStatus(k) }));
    if (after === before) return;
    localStorage.setItem("sessions", JSON.stringify(after));
    if (after.ended[0] !== before.ended[0]) cx.notify();
  }

  async load(cx) {
    // Null is no board at all, which is fine without HQ. One that can't be read says nothing new, so
    // the questions stay as they were until it can.
    const board = await readTextFile(`${hqDir()}/board.md`).catch(() => undefined);
    if (board === undefined) {
      this.board = null;
      cx.timer.after(TICK_MS, (cx) => cx.spawn((cx) => this.load(cx)));
      return cx.notify();
    }
    const questions = questionsOn(board, userHome());
    // A question opens its doc only when the Docs page has it.
    for (const q of questions) if (q.doc && !(await this.onDocsPage(q.doc))) q.doc = null;
    const files = await fs.readdir(`${hqDir()}/closes-archive`).catch(() => []);
    // Only as many as could be shown, since each is read.
    const reports = await Promise.all(archived(files).slice(0, SHOWN).map(async (report) => {
      if (!this.said.has(report.file)) this.said.set(report.file, await readTextFile(`${hqDir()}/closes-archive/${report.file}`).then((text) => outcome(text ?? ""), () => null));
      return { ...report, say: this.said.get(report.file) };
    }));
    const read = { found: board != null, unreadable: unreadable(board) };
    if (JSON.stringify([questions, reports, read]) === JSON.stringify([this.questions, this.reports, this.board])) return;
    this.questions = questions;
    this.reports = reports;
    this.board = read;
    if (board != null) this.answering.forget(questions);
    cx.notify();
  }

  async onDocsPage(path) {
    if (taskOf(path, userHome()) === null) return false;
    return (await readTextFile(path).catch(() => null)) != null;
  }

  // Watching starts again before each load, so a save during one isn't missed.
  async watch(cx) {
    for (;;) {
      try {
        let next = watchFolder(hqDir());
        next.catch(() => {});
        // What was there already, or was saved while nothing watched, like a first HQ's board.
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

  // What waits on the person: the questions, in groups that each go to one session, and the docs
  // that ask something no question here does. `open` is how many of them still wait, and `older`
  // how many more docs do that were last saved before yesterday.
  answers() {
    const hq = hqTerminal(), questions = hq ? this.questions : [];
    const groups = this.answering.groups(questions, hq && { address: hq.address, name: nameOf(hq) });
    const asked = new Set(groups.flatMap((group) => group.asks.map((ask) => ask.path)));
    const needs = shared(NEEDS_DOCS) ?? [], docs = needs.filter((doc) => asksNow(doc.at) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups)));
    const older = needs.filter((doc) => !asksNow(doc.at) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups))).length;
    const waiting = groups.flatMap((group) => group.asks).filter((ask) => !this.answering.answer(ask).sent);
    return { groups, docs, older, waiting, open: waiting.length + docs.length };
  }

  // What the folded sidebar keeps of the sections, under the agents' icons: how many wait on an
  // answer, and the worst of the pipeline while it's one to act on or wait for. Finished has nothing
  // there, since nothing in it waits on anyone. `open` unfolds the sidebar at a section.
  rail(t, open) {
    const answers = this.answers(), { waiting, docs } = answers, clear = this.quiet(answers)?.kind === "clear", all = [...waiting.map((ask) => ask.title), ...docs.map((doc) => doc.title)];
    const rows = this.pipeline.rows().filter((row) => stateOf(row.state).folded), worst = this.worst();
    if (!all.length && !clear && !worst) return null;
    // Three name what it is without a tooltip taller than the rail's rows.
    const list = (names) => `${names.slice(0, 3).join(", ")}${names.length > 3 ? `, and ${names.length - 3} more` : ""}`;
    const cell = (id, section, tip, child) => h_flex().id(id).w(36).h(26).items_center().justify_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(tip).on_click((_e, cx) => { localStorage.setItem(`${section}.folded`, "false"); open(section, cx); }).child(child);
    return v_flex().flex_none().items_center().child(div().w(20).h(1).my(6).bg(t.border))
      .when(all.length > 0, (el) => el.child(cell("answer-count", "answer", `${TITLES.answer}: ${list(all)}`, number(t, all.length))))
      .when(clear, (el) => el.child(cell("answer-clear", "answer", CLEAR, svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2))))
      .when(Boolean(worst), (el) => el.child(cell("pipeline-mark", "pipeline", `Pipeline: ${list(rows.map((row) => `${row.name} ${wordsOf(row)}`))}`, svg(worst.icon).size(ICON).text_color(t[worst.color]))));
  }

  // Each section's rows are drawn through here, which notes what they are and how tall they come
  // out, so `bottom` knows which headings are below the edge and the list can scroll to a row.
  lay(section, id, el, { margin = 0, heading = false, group = null } = {}) {
    this.laid.push({ section, id, margin, heading, group });
    return el.on_size_change((size, cx) => {
      this.heights.set(id, size.height / (settings().zoom ?? 1));
      this.moved(cx);
    });
  }

  toAnswer(t, width) {
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX, { groups, docs, older, open } = this.answers(), any = this.anyAnswers = groups.length + docs.length + older > 0;
    const row = (id, el, more) => el && this.lay("answer", id, el, more);
    return this.section(t, "answer", any, open, () => [
      ...groups.flatMap((group) => [...group.asks.map((ask) => row(idOf(group, ask), this.question(t, group, ask, room))), row(`send ${group.id}`, this.sendBar(t, group, room), { group })]).filter(Boolean),
      ...docs.map((doc, i) => { const apart = i === 0 && groups.length > 0; return row(`doc ${doc.path}`, this.doc(t, doc, now, apart), { margin: apart ? APART : 0 }); }),
      ...(older ? [row("older", this.older(t, older))] : []),
    ], this.recommendAll(t, groups, open, width - SIDES_PX));
  }

  // What "g" is in chat: it picks the recommended choice wherever there's no answer yet, and each
  // group's button then names what goes out. In the heading, whose right side is free.
  recommendAll(t, groups, open, room) {
    const left = groups.filter((group) => !this.answering.sending(group)).map((group) => [group, this.answering.leftToRecommend(group)]).filter(([, asks]) => asks.length), asks = left.flatMap(([, some]) => some);
    if (!asks.length) return null;
    const fits = (label) => !twoLines(`${TITLES.answer} ${open} ${label}`, TEXT, room - 2 * GAP).rest;
    const label = (asks.length > 1 ? ["Use all recommended", "Use recommended"] : ["Use recommended"]).find(fits) ?? (asks.length > 1 ? "Use all" : "Use pick");
    const picks = asks.map((ask) => `${ask.id ?? ""}${ask.options.find((o) => o.recommended).letter}`).join(" ");
    return h_flex().id("recommend-all").h(ROW - 4).px(6).mx(-6).flex_none().items_center().rounded(RADIUS).cursor_pointer().font_normal().text_color(t.muted)
      .hover((s) => s.bg(t.selected).text_color(t.foreground)).active((s) => s.opacity(0.8)).tooltip(`Pick ${picks}. Nothing goes out until you press Send.`)
      .on_click((_e, cx) => { cx.stop_propagation(); for (const [group] of left) this.answering.recommend(group); cx.notify(); }).child(label);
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
    this.width = width;
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX;
    const finished = finishedList(this.reports, this.ended().ended, now);
    return [
      ...this.toAnswer(t, width),
      ...this.inPipeline(t, width),
      ...this.section(t, "finished", finished.length > 0, finished.length, () => finished.map((f) => this.lay("finished", `finished ${f.name} ${f.at}`, this.finished(t, f, now, room)))),
    ];
  }

  // What Inbox says beside its name with no answer left to give: { kind, says, short, go }.
  //   agents    an agent stopped on a prompt, which the list above has too
  //   clear     nothing is asked of you anywhere, not even by an older doc
  //   unknown   a board this sidebar can't read may be asking, so it isn't called clear
  // Null while Herdr starts, and with older docs, which have a line of their own. A machine that's
  // offline doesn't count, or one that stays off would hide the answer for good.
  quiet({ open, older }) {
    if (open > 0 || loading()) return null;
    const all = terminals(), needs = needingYou(listedAgents(all), all);
    if (needs.length) {
      const one = needs.length === 1 && all.find((k) => k.address === needs[0]), count = `${needs.length} ${needs.length === 1 ? "needs" : "need"} you`;
      return { kind: "agents", says: one ? `${nameOf(one) || "An agent"} needs you` : `${needs.length} agents need you`, short: count, go: one ? one.address : null };
    }
    if (older > 0 || this.board === undefined || machines().some((m) => m.layout === "loading")) return null;
    const hq = hqTerminal(), count = this.questions.length;
    if (!hq && this.board && count > 0) return { kind: "unknown", says: `HQ closed with ${count} ${count === 1 ? "question" : "questions"} open` };
    if (!this.board || this.board.unreadable || (hq && !this.board.found) || all.some((k) => isHq(k) && k.address !== hq?.address)) return { kind: "unknown", says: "Can't read HQ's questions" };
    return { kind: "clear", says: CLEAR, short: "All clear" };
  }

  // A heading like the Agents one, under a line the sidebar's full width, that folds its rows.
  // `control` sits at the heading's end while its rows show.
  section(t, id, any, count, rows, control = null) {
    // Inbox is always there, so a glance says whether you're needed. With no rows it has nothing to fold.
    if (!any && id !== "answer") return [];
    const key = `${id}.folded`, folded = any && localStorage.getItem(key) === "true";
    const heading = this.heading(t, id, count, folded, any ? (cx) => { localStorage.setItem(key, String(!folded)); cx.notify(); } : null, folded ? null : control).mt(HEADING_TOP).mb(HEADING_BOTTOM);
    return [
      this.lay(id, `rule ${id}`, this.rule(t, id, count), { margin: RULE_TOP }),
      this.lay(id, `heading ${id}`, heading, { margin: HEADING_TOP + HEADING_BOTTOM, heading: true }),
      ...(folded ? [] : rows()),
    ];
  }

  // Inbox's line carries a tint down behind its heading, as the Docs homepage has behind its
  // own: red while something needs you, green when all is clear, and none while neither is known.
  rule(t, id, count) {
    const line = div().id(`rule-${id}`).flex_none().h(1).mx(-8).mt(RULE_TOP).bg(t.border), kind = id === "answer" && !count && this.quiet(this.answers())?.kind;
    if (id !== "answer" || !(count || kind === "agents" || kind === "clear")) return line;
    return line.relative().child(wash(needsHue(t, kind !== "clear"), TINT, TINT_STRENGTH));
  }

  // `closed`: its rows aren't in sight, so Pipeline says its worst state, where the folded
  // sidebar would too.
  heading(t, id, count, closed, onClick, control = null) {
    const worst = id === "pipeline" && closed && this.worst(), quiet = id === "answer" && count === 0 ? this.quiet(this.answers()) : null;
    const click = onClick ?? (quiet?.go ? () => goTo(quiet.go) : null);
    return h_flex().id(`section-${id}`).h(ROW).px(8).gap(6).flex_none().items_center().rounded(RADIUS).font_medium().text_color(t.dim)
      .when(Boolean(click), (el) => el.hover((s) => s.bg(t.hover)).cursor_pointer().on_click((_e, cx) => click(cx)))
      .child(div().flex_none().child(TITLES[id])).when(count > 0, (el) => el.child(div().text_color(id === "answer" ? t.ansi9 : t.dim).child(figures(count, TEXT))))
      .when(Boolean(quiet), (el) => el.child(this.quietLine(t, quiet)))
      .child(div().flex_1())
      .when(Boolean(control), (el) => el.child(control))
      .when(Boolean(worst), (el) => el.child(svg(worst.icon).size(ICON).text_color(t[worst.color])))
      .when(closed, (el) => el.child(svg(`${CHROME}/chevron-right.svg`).size(ICON)));
  }

  // In the count's place, shorter on a narrow sidebar.
  quietLine(t, { kind, says, short }) {
    const clear = kind === "clear", room = this.width - SIDES_PX - GAP - (clear ? ICON + 4 : 0);
    const fits = !twoLines(`${TITLES.answer} ${says}`, TEXT, room).rest, words = fits ? says : short ?? says;
    return h_flex().id("inbox-quiet").min_w(0).gap(4).items_center().font_normal().when(!fits, (el) => el.tooltip(says))
      .when(clear, (el) => el.child(svg(`${CHROME}/check.svg`).size(ICON).flex_none().text_color(t.ansi2)))
      .child(div().min_w(0).truncate().text_color(clear ? t.muted : kind === "agents" ? t.ansi9 : t.dim).child(words));
  }

  worst() { const state = this.pipeline.rows().map((row) => stateOf(row.state)).find((s) => s.folded); return state ?? null; }

  // ---- a short window

  // What stays at the list's bottom edge: each heading that is below it, so a section never goes
  // unseen, and the Send button once something is picked, so it's there to press while its own
  // place is below the edge. `above` is how tall the agents are and `room` the list with what is
  // kept under it, so what's kept never changes the answer.
  below(scroll, above, room) {
    if (above === undefined || !room) return { headings: [], group: null };
    // A pixel of give, since sizes come back rounded at a zoom like 110%.
    const end = scroll.offset().y + room + 1, headings = [], tall = (row) => this.heights.get(row.id) ?? ROW;
    let at = above;
    const placed = this.laid.map((row) => ({ ...row, end: (at += tall(row) + row.margin) }));
    for (const row of placed.filter((one) => one.heading).reverse()) {
      if (row.end <= end - headings.length * ROW) break;
      headings.unshift(row.section);
    }
    const waits = (group) => this.answering.waiting(group).length > 0 || this.answering.sending(group) || this.answering.failed?.group === group.id;
    // With picks for two sessions, the one whose question is open.
    // While more sits under it, the list's last stretch is faded, and a faded button looks off.
    const edge = end - headings.length * ROW;
    const bars = headings.includes("answer") ? [] : placed.filter((row) => row.group && waits(row.group) && row.end > edge - (at > edge ? LIST_FADE : 0));
    const bar = bars.find(({ group }) => this.answering.opened?.startsWith(`${group.id}|`)) ?? bars[0];
    // Where the button would take the heading's own room, the heading is what leads to both.
    const heading = bar && placed.find((row) => row.heading && row.section === "answer");
    if (heading && heading.end > end - headings.length * ROW - tall(bar)) return { headings: ["answer", ...headings], group: null };
    return { headings, group: bar?.group ?? null };
  }

  // Draws it, and takes room from the list rather than covering its last rows.
  bottom(t, width, scroll, above, room) {
    const { headings, group } = this.below(scroll, above, room);
    this.look = { scroll, above, room };
    this.kept = keptKey(headings, group);
    if (!headings.length && !group) return null;
    const { open } = this.answers(), counts = { answer: open, pipeline: this.pipeline.rows().length, finished: finishedList(this.reports, this.ended().ended, Date.now()).length };
    return v_flex().id("sections-below").flex_none().px(8).border_t(1).border_color(t.border)
      .when(Boolean(group), (el) => el.child(this.sendBar(t, group, width - SIDES_PX - INDENT_PX).pt(6).pb(6).when(headings.length > 0, (bar) => bar.mx(-8).px(16).border_b(1).border_color(t.border))))
      .children(headings.map((id) => { const any = id !== "answer" || this.anyAnswers; return this.heading(t, id, counts[id], any, any ? (cx) => { localStorage.setItem(`${id}.folded`, "false"); this.reveal = { section: id }; cx.notify(); } : null); }));
  }

  // Redraws only when what is kept there changes, not on every wheel step.
  moved(cx) {
    if (!this.look) return;
    const { headings, group } = this.below(this.look.scroll, this.look.above, this.look.room);
    if (keptKey(headings, group) !== this.kept) cx.notify();
  }

  // Scrolls to what was asked for by `reveal`: { section } to its end and then back to its heading,
  // so a section taller than the list starts at its top, or { id } to one row, the same way. `first`
  // is how many of the list's children come before the sections.
  scrollTo(scroll, first, cx) {
    const want = this.reveal, at = (find) => this.laid.findIndex(find) + first;
    this.reveal = null;
    if (!want) return;
    const end = this.laid.findLastIndex((row) => (want.id ? row.id === want.id : row.section === want.section));
    if (end < 0) return;
    scroll.scroll_to_item(end + first);
    // A request runs after layout, and only the last one made before it.
    cx.timer.after(50, (cx) => { scroll.scroll_to_item(want.id ? at((row) => row.id === want.id) : at((row) => row.heading && row.section === want.section)); cx.notify(); });
  }

  // Opens in place to its choices, one question at a time. One whose choices can't be read opens
  // its doc, or goes to HQ, where the answer is typed.
  question(t, group, ask, room) {
    const { answering } = this, id = idOf(group, ask), name = ask.boardKey ? ask.id : `${group.id}-${ask.key}`, answer = answering.answer(ask), can = ask.options.length > 0, open = can && answering.opened === id;
    const { first, rest, cut } = twoLines(ask.title, TEXT, room), chosen = answer.pick ?? ask.options.find((o) => o.recommended)?.letter, option = ask.options.find((o) => o.letter === chosen);
    // The choice comes first and who asked is on the card, so a cut never takes the letter.
    const tag = `${ask.id ?? ""}${chosen}`, named = option?.label ? `${tag}: ${option.label}` : tag, note = answer.note?.trim();
    const why = !option?.why ? "" : option.label ? `${/[.!?]$/.test(option.label) ? "" : "."} ${option.why}` : `: ${option.why}`;
    const words = answer.pick ? named : note, done = Boolean(words) && !answer.sent;
    // Its choices say the rest while they show.
    const says = answer.sent ? `Sent ${words}` : open ? ask.who : answer.pick ? `Your pick ${named}` : note ? `Your note: ${note}` : chosen ? `Recommended ${named}${why}` : ask.who;
    const under = twoLines(says, TEXT, room);
    const click = (cx) => {
      if (can) { answering.opened = open ? null : id; if (!open) this.reveal = { id }; cx.notify(); return; }
      if (ask.path) openDoc(ask.path); else goTo(group.to.address);
    };
    const row = h_flex().id(`question-row-${name}`).px(8).pt(6).pb(open ? 4 : 6).gap(6).items_start().rounded(RADIUS).cursor_pointer().hover((s) => s.bg(t.hover))
        .when(open || !can, (el) => el.tooltip(open ? `${cut ? `${ask.title}. ` : ""}Hide the choices` : `${cut ? `${ask.title}. ` : ""}${under.cut ? `${says} ` : ""}${ask.path ? "Open its doc" : "Go to HQ"}`))
        .on_click((_e, cx) => click(cx))
        .child(answer.sent ? mark(svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2)) : ask.id ? asIcon(number(t, ask.id, done ? t.dim : t.ansi9), ask.id) : mark(svg("mods/tc-docs/file-text.svg").size(ICON).text_color(t.accent)))
        // Once answered its question is quiet, so what's left to answer stands out.
        .child(v_flex().flex_1().min_w(0).when(Boolean(answer.sent) || (done && !open), (el) => el.text_color(t.muted))
          .child(line(first)).when(Boolean(rest), (el) => el.child(line(rest)))
          .child(v_flex().id(`says-${name}`).mt(2).text_color(done && !open ? t.foreground : chosen && !open ? t.muted : t.dim).child(line(under.first)).when(Boolean(under.rest), (el) => el.child(line(under.rest)))));
    return v_flex().id(`question-${name}`).flex_none().child(open || !can ? row : hoverCard(`question-${name}`, t, row, this.choicesCard(t, ask, answer), { beside: true }))
      .when(open, (el) => el.child(v_flex().pl(INDENT_PX).pb(6).gap(2)
        .children(ask.options.map((option) => this.choice(t, group, ask, option, name, answer.pick === option.letter, room - LETTER_PX - GAP - 8)))
        .when(Boolean(answer.note?.trim()), (box) => box.child(div().id(`note-${name}`).px(8).pt(2).truncate().text_color(t.dim).tooltip(answer.note.trim()).child(`Your note: ${answer.note.trim().replace(/\s+/g, " ")}`)))
        // Its doc has the whole reasons, and a box for an answer that isn't one of these.
        .when(Boolean(ask.path), (box) => box.child(h_flex().id(`question-doc-${name}`).px(8).py(5).rounded(RADIUS).cursor_pointer().text_color(t.accent)
          .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)).tooltip("Open its doc, with the full reasons and a box for your own words").on_click(() => openDoc(ask.path))
          .child(div().w(LETTER_PX + GAP).flex_none()).child(line("Write your own in the doc").flex_1().min_w(0))))));
  }

  // What resting on a closed question shows: all of it, with each choice's whole reason.
  choicesCard(t, ask, answer) {
    return v_flex().gap(10).child(v_flex().child(div().font_semibold().child(ask.id ? `${ask.id}. ${ask.title}` : ask.title)).child(div().text_color(t.dim).child(`Asked by ${ask.who}`)))
      .children(ask.options.map((option) => h_flex().gap(GAP).items_start()
        .child(div().w(LETTER_PX).flex_none().text_color(t.dim).child(option.letter))
        .child(v_flex().flex_1().min_w(0)
          .child(h_flex().gap(GAP).items_start().child(div().flex_1().min_w(0).when(Boolean(option.label), (el) => el.font_medium()).child(option.label || whole(option)))
            .when(option.recommended || answer.pick === option.letter, (el) => el.child(div().flex_none().text_color(t.dim).child(answer.pick === option.letter ? "Your pick" : "Recommended"))))
          .when(Boolean(option.label && option.why), (el) => el.child(div().text_color(t.muted).child(whole(option)))))))
      .when(Boolean(answer.note?.trim()), (el) => el.child(div().text_color(t.muted).child(`Your note: ${answer.note.trim()}`)));
  }

  choice(t, group, ask, option, name, on, room) {
    const only = option.label || option.why, locked = this.answering.sending(group), beside = option.recommended && !twoLines(only, TEXT, room - TAG_PX).rest, first = option.why || only;
    // Shortened where the whole word would be left on a line by itself.
    const lead = !option.recommended || beside ? "" : twoLines(`Recommended: ${first}`, TEXT, room).first.length > "Recommended:".length ? "Recommended: " : "Rec: ";
    // This is where you choose, so nothing here is cut.
    const wrapped = (text) => div().min_w(0).line_height(`${LINE_PX}px`).child(text), why = option.label && option.why ? lead + option.why : "";
    return h_flex().id(`choice-${name}-${option.letter}`).px(7).py(4).gap(GAP).items_start().rounded(RADIUS)
      // A pick is outlined as Docs outlines it, since the fill alone is what any selected row has.
      .border_1().border_color(on ? `${t.foreground}90` : `${t.foreground}00`).when(on, (el) => el.bg(t.selected))
      .when(Boolean(option.more), (el) => el.tooltip(option.more))
      .when(!locked, (el) => el.cursor_pointer().hover((s) => s.bg(on ? t.selected : t.hover)).active((s) => s.bg(t.selected)).on_click((_e, cx) => { this.answering.pick(group, ask, option.letter); cx.notify(); }))
      // On the line its words start, so it shares their baseline. A ring around it drew soft at this size.
      .child(line(option.letter).w(LETTER_PX).flex_none().text_color(on ? t.foreground : t.dim).when(on, (el) => el.font_semibold()))
      .child(v_flex().flex_1().min_w(0)
        // A choice can be a whole sentence with no name, which would be a lot of bold.
        .child(h_flex().gap(GAP).items_start().child(wrapped(why ? only : lead + only).flex_1().when(Boolean(option.label), (el) => el.font_medium())).when(beside, (el) => el.child(line("Recommended").flex_none().text_color(t.dim))))
        .when(Boolean(why), (el) => el.child(wrapped(why).text_color(t.muted))));
  }

  // Under a group's questions once something is picked: one button, with what goes out and to whom.
  sendBar(t, group, room) {
    const { answering } = this, waiting = answering.waiting(group), sending = answering.sending(group), failed = answering.failed?.group === group.id ? answering.failed.text : null;
    if (!waiting.length && !sending && !failed) return null;
    const ids = waiting.map((ask) => `${ask.id ?? ""}${answering.answer(ask).pick ?? ""}`).join(" "), to = ` to ${group.to.name}`;
    const named = waiting.every((ask) => ask.id) ? [`Send ${ids}${to}`, `Send ${ids}`] : [], counted = `Send ${waiting.length === 1 ? "answer" : `${waiting.length} answers`}`;
    // 22: the button's padding and border, and the bar is as wide as a row with no icon.
    const fits = (words) => !twoLines(words, TEXT, room + INDENT_PX - 22).rest;
    const label = sending ? "Sending…" : [...named, `${counted}${to}`].find(fits) ?? counted;
    return v_flex().id(`send-bar-${group.id}`).flex_none().px(8).pt(4).pb(8).gap(6)
      .when(waiting.length > 0 || sending, (bar) => bar.child(h_flex().justify_end().child(h_flex().id(`send-${group.id}`).h(ROW).px(11).max_w_full().items_center().rounded(RADIUS).font_medium().bg(t.solid).text_color(t.solid_foreground)
        .when(sending, (b) => b.opacity(0.6)).when(!sending, (b) => b.cursor_pointer().tooltip(named[0] ?? `${counted}${to}`).hover((s) => s.opacity(0.9)).active((s) => s.opacity(0.8)).on_click((_e, cx) => { cx.spawn((cx) => answering.send(group, cx)); }))
        .child(div().min_w(0).truncate().child(label)))))
      .when(Boolean(failed), (el) => el.child(div().id(`send-failed-${group.id}`).text_color(t.ansi9).line_height(`${LINE_PX}px`).child(failed)));
  }

  doc(t, doc, now, apart) {
    return h_flex().id(`needs-${doc.path}`).h(ROW).px(8).gap(GAP).when(apart, (el) => el.mt(APART)).flex_none().items_center().rounded(RADIUS).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(`${doc.title}. ${doc.ask}`).on_click(() => openDoc(doc.path))
      .child(svg("mods/tc-docs/file-text.svg").size(ICON).flex_none().text_color(t.accent))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(doc.title))
      .child(div().flex_none().text_color(t.dim).child(shortDay(doc.at, now)));
  }

  // Docs that asked before yesterday, in one quiet line the red count leaves out: a reminder, and
  // the way to them.
  older(t, count) {
    return h_flex().id("older-docs").h(ROW).px(8).gap(GAP).flex_none().items_center().rounded(RADIUS).cursor_pointer().text_color(t.dim)
      .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)).tooltip("Docs that asked you something before yesterday").on_click(() => openList())
      .child(div().w(ICON).flex_none()).child(`${count} older waiting`);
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

// As the Docs homepage says it.
const CLEAR = "Nothing needs you";
const TITLES = { answer: "Inbox", pipeline: "Pipeline", finished: "Finished" };
const idOf = (group, ask) => `${group.id}|${ask.boardKey ?? ask.key}`;
const keptKey = (headings, group) => [...headings, group?.id].join("|");

// The lists' fades: about a row's two status lines, so a cut that falls between rows still
// fades text and shows that more sits past it (16px fell on a row's empty padding).
export const LIST_FADE = 32;
// A choice's whole reason, where its first sentence isn't all of it.
const whole = (option) => option.more ?? option.why;
// An icon where a question's number would be, in the column of every other icon.
const mark = (icon) => div().flex_none().mt(2).mr(2).child(icon);
const line = (text) => div().h(LINE_PX).line_height(`${LINE_PX}px`).truncate().child(text);
// A question's number, or how many wait. On a question it takes an icon's place, where two digits
// fit, so every question's words start on one column; a third widens it. The widest two run a
// pixel over, into the gap, so they're kept on one line.
const number = (t, n, color = t.ansi9) => div().flex_none().whitespace_nowrap().h(LINE_PX).line_height(`${LINE_PX}px`).font_semibold().text_color(color).child(String(n));
const asIcon = (el, n) => (String(n).length < 3 ? el.w(ICON + 2) : el.min_w(ICON + 2));

// Shows a session: its pane, or a peek at one with none.
const goTo = (address) => { const pane = agents().find((a) => a.address === address)?.pane; if (pane) run("pane.focus", { pane }); else if (address) run("terminal.peek", { terminal: address }); };
// The Docs sidebar row opens it, where the person has the page set to open.
const openDoc = (path) => run(`tc-docs.read=${path}`);
