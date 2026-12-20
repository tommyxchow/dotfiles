// The sections under the agents: To answer, with the questions waiting on the person, each
// answered in place, and the docs that need them otherwise; Pipeline, with work on its way out
// (pipeline.js); and Finished, with the last few sessions that ended. None needs HQ: with none running the questions are those in the docs
// live sessions wrote, and older docs are left to the Docs page, and the sessions are the ones this sidebar saw end. A section with
// nothing in it isn't drawn.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, home, machines, readTextFile, run, settings, shared, terminals, watchFolder } from "herdr";
import * as fs from "fs/promises";
import { SHOWN, archived, endedSessions, finishedList, outcome, questionsOn, shortDay } from "./asks.js";
import { Answering } from "./answering.js";
import { Pipeline, stateOf, tipOf, wordsOf } from "./pipeline.js";
import { textButton } from "./shared/buttons.js";
import { openList } from "./shared/docs-open.js";
import { asksNow, taskOf, NEEDS_DOCS } from "./shared/docs-page.js";
import { figures } from "./shared/figures.js";
import { twoLines } from "./shared/lines.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { ownTitle } from "./shared/titles.js";
import { SHELLS_ONLY, shownStatus } from "./shared/waiting.js";

// Often enough that an ended session shows within about 15 seconds; a look only compares lists.
const TICK_MS = 5000;
// No such folder yet, or too many watches: look again this often, like the Docs page does.
const RETRY_MS = 60_000;
// A row's text starts after its icon and its gap; its padding and the list's take 16 a side.
const GAP = 8, INDENT_PX = ICON + GAP, SIDES_PX = 32;
// A line of a row's words, as tall as an agent's status line.
const LINE_PX = 18;
// A choice's letter, in a column as wide as an icon so its words start where a row's would, and
// "Recommended" at the end of one, with a gap. With less room than this the tag goes under a
// choice that doesn't fit beside it, which would otherwise break after a word or two.
const LETTER_PX = ICON, TAG_PX = 92, TAG_BESIDE_FROM = 200;
// What a pipeline row's name keeps: about nine letters. Where its state's words would leave less,
// they shorten to the pull request's number, or go, since the icon and the tooltip say the rest.
const NAME_PX = 70;
// The space around a section's line, its heading, and the first doc under the questions, which a
// row's measured height leaves out.
const RULE_TOP = 10, HEADING_TOP = 8, HEADING_BOTTOM = 2, APART = 6;
const CHROME = "mods/workspace-chrome";

const slash = (p) => p.replace(/\\/g, "/");
const userHome = () => slash(home());
const hqDir = () => `${userHome()}/.local/state/hq`;
// HQ's terminal while an agent runs in it. The label outlives the session, so a shell left
// behind in that terminal doesn't count.
const hqTerminal = () => terminals().find((k) => k.state === "live" && k.labels?.["tc.agent"] === "hq" && k.program?.agent && !k.address.includes("/"));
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
    const board = await readTextFile(`${hqDir()}/board.md`).catch(() => null);
    const questions = questionsOn(board, userHome());
    // A question opens its doc only when the Docs page has it.
    for (const q of questions) if (q.doc && !(await this.onDocsPage(q.doc))) q.doc = null;
    const files = await fs.readdir(`${hqDir()}/closes-archive`).catch(() => []);
    // Only as many as could be shown, since each is read.
    const reports = await Promise.all(archived(files).slice(0, SHOWN).map(async (report) => {
      if (!this.said.has(report.file)) this.said.set(report.file, await readTextFile(`${hqDir()}/closes-archive/${report.file}`).then((text) => outcome(text ?? ""), () => null));
      return { ...report, say: this.said.get(report.file) };
    }));
    if (JSON.stringify([questions, reports]) === JSON.stringify([this.questions, this.reports])) return;
    this.questions = questions;
    this.reports = reports;
    // A board that can't be read for a moment still asks what it did.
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
    const { waiting, docs } = this.answers(), all = [...waiting.map((ask) => ask.title), ...docs.map((doc) => doc.title)];
    const rows = this.pipeline.rows().filter((row) => stateOf(row.state).folded), worst = this.worst();
    if (!all.length && !worst) return null;
    // Three name what it is without a tooltip taller than the rail's rows.
    const list = (names) => `${names.slice(0, 3).join(", ")}${names.length > 3 ? `, and ${names.length - 3} more` : ""}`;
    const cell = (id, section, tip, child) => h_flex().id(id).w(36).h(26).items_center().justify_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
      .tooltip(tip).on_click((_e, cx) => { localStorage.setItem(`${section}.folded`, "false"); open(section, cx); }).child(child);
    return v_flex().flex_none().items_center().child(div().w(20).h(1).my(6).bg(t.border))
      .when(all.length > 0, (el) => el.child(cell("answer-count", "answer", `To answer: ${list(all)}`, number(t, all.length))))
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
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX, { groups, docs, older, open } = this.answers(), any = groups.length + docs.length + older > 0;
    const row = (id, el, more) => el && this.lay("answer", id, el, more);
    return this.section(t, "answer", any, open, () => [
      ...groups.flatMap((group) => [...group.asks.map((ask) => row(idOf(group, ask), this.question(t, group, ask, room))), row(`send ${group.id}`, this.sendBar(t, group, room), { group })]).filter(Boolean),
      ...docs.map((doc, i) => { const apart = i === 0 && groups.length > 0; return row(`doc ${doc.path}`, this.doc(t, doc, now, apart), { margin: apart ? APART : 0 }); }),
      ...(older ? [row("older", this.older(t, older))] : []),
    ]);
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
    return h_flex().id(`work-${row.id}`).h(ROW).px(8).gap(GAP).flex_none().items_center().rounded(RADIUS).cursor_pointer()
      .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)).tooltip(tipOf(row)).on_click((_e, cx) => { if (row.url) cx.open_url(row.url); else goTo(row.address); })
      .child(svg(icon).size(ICON).flex_none().text_color(t[color]))
      .child(div().flex_1().min_w(0).truncate().child(row.name))
      .when(Boolean(says), (el) => el.child(div().flex_none().text_color(loud ? t.ansi9 : t.dim).child(says)));
  }

  rows(t, width) {
    this.laid = [];
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX;
    const finished = finishedList(this.reports, this.ended().ended, now);
    return [
      ...this.toAnswer(t, width),
      ...this.inPipeline(t, width),
      ...this.section(t, "finished", finished.length > 0, finished.length, () => finished.map((f) => this.lay("finished", `finished ${f.name} ${f.at}`, this.finished(t, f, now, room)))),
    ];
  }

  // A heading like the Agents one, under a line the sidebar's full width, that folds its rows.
  section(t, id, any, count, rows) {
    if (!any) return [];
    const key = `${id}.folded`, folded = localStorage.getItem(key) === "true";
    const heading = this.heading(t, id, count, folded, (cx) => { localStorage.setItem(key, String(!folded)); cx.notify(); }).mt(HEADING_TOP).mb(HEADING_BOTTOM);
    return [
      this.lay(id, `rule ${id}`, div().id(`rule-${id}`).flex_none().h(1).mx(-8).mt(RULE_TOP).bg(t.border), { margin: RULE_TOP }),
      this.lay(id, `heading ${id}`, heading, { margin: HEADING_TOP + HEADING_BOTTOM, heading: true }),
      ...(folded ? [] : rows()),
    ];
  }

  // `closed`: its rows aren't in sight, so Pipeline says its worst state, where the folded
  // sidebar would too.
  heading(t, id, count, closed, onClick) {
    const worst = id === "pipeline" && closed && this.worst();
    return h_flex().id(`section-${id}`).h(ROW).px(8).gap(6).flex_none().items_center().rounded(RADIUS).font_medium().text_color(t.dim)
      .hover((s) => s.bg(t.hover)).cursor_pointer().on_click((_e, cx) => onClick(cx))
      .child(TITLES[id]).when(count > 0, (el) => el.child(div().text_color(id === "answer" ? t.ansi9 : t.dim).child(figures(count, TEXT)))).child(div().flex_1())
      .when(Boolean(worst), (el) => el.child(svg(worst.icon).size(ICON).text_color(t[worst.color])))
      .when(closed, (el) => el.child(svg(`${CHROME}/chevron-right.svg`).size(ICON)));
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
    const bars = headings.includes("answer") ? [] : placed.filter((row) => row.group && waits(row.group) && row.end > end - headings.length * ROW);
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
      .children(headings.map((id) => this.heading(t, id, counts[id], true, (cx) => { localStorage.setItem(`${id}.folded`, "false"); this.reveal = { section: id }; cx.notify(); })));
  }

  // Redraws only when what is kept there changes, not on every wheel step.
  moved(cx) {
    if (!this.look) return;
    const { headings, group } = this.below(this.look.scroll, this.look.above, this.look.room);
    if (keptKey(headings, group) !== this.kept) cx.notify();
  }

  // Scrolls to what was asked for by `reveal`: { section } to its end and then back to its heading,
  // so a section taller than the list starts at its top, or { id } to one row. `first` is how many
  // of the list's children come before the sections.
  scrollTo(scroll, first, cx) {
    const want = this.reveal, at = (find) => this.laid.findIndex(find) + first;
    this.reveal = null;
    if (!want) return;
    if (want.id) { if (this.laid.some((row) => row.id === want.id)) scroll.scroll_to_item(at((row) => row.id === want.id)); return; }
    const end = this.laid.findLastIndex((row) => row.section === want.section);
    if (end < 0) return;
    scroll.scroll_to_item(end + first);
    // A request runs after layout, and only the last one made before it.
    cx.timer.after(50, (cx) => { scroll.scroll_to_item(at((row) => row.heading && row.section === want.section)); cx.notify(); });
  }

  // Opens in place to its choices, one question at a time. One whose choices can't be read opens
  // its doc, or goes to HQ, where the answer is typed.
  question(t, group, ask, room) {
    const { answering } = this, id = idOf(group, ask), name = ask.boardKey ? ask.id : `${group.id}-${ask.key}`, answer = answering.answer(ask), can = ask.options.length > 0, open = can && answering.opened === id;
    const { first, rest, cut } = twoLines(ask.title, TEXT, room);
    const said = (letter) => { const o = ask.options.find((option) => option.letter === letter); return `${ask.id ?? ""}${letter}${o?.label ? `, ${o.label}` : ""}`; };
    const pick = ask.options.find((o) => o.recommended), words = answer.pick ? said(answer.pick) : answer.note?.trim();
    const says = answer.sent ? `Sent ${words}` : words || (pick && `pick ${said(pick.letter)}`);
    // Once there's an answer, it matters more than who asked: on a narrow sidebar it takes the line.
    const who = !words || !twoLines(`${ask.who} · ${says}`, TEXT, room).rest;
    const click = (cx) => {
      if (can) { answering.opened = open ? null : id; if (!open) this.reveal = { id }; cx.notify(); return; }
      if (ask.path) openDoc(ask.path); else goTo(group.to.address);
    };
    return v_flex().id(`question-${name}`).flex_none()
      .child(h_flex().id(`question-row-${name}`).px(8).pt(7).pb(open ? 4 : 8).gap(6).items_start().rounded(RADIUS).cursor_pointer()
        .hover((s) => s.bg(t.hover)).tooltip(`${cut ? `${ask.title}. ` : ""}${can ? (open ? "Hide the choices" : "Show the choices") : ask.path ? "Open its doc" : "Go to HQ"}`)
        .on_click((_e, cx) => click(cx))
        .child(answer.sent ? mark(svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2)) : ask.id ? asIcon(number(t, ask.id), ask.id) : mark(svg("mods/tc-docs/file-text.svg").size(ICON).text_color(t.accent)))
        .child(v_flex().flex_1().min_w(0).when(Boolean(answer.sent), (el) => el.text_color(t.muted))
          .child(line(first)).when(Boolean(rest), (el) => el.child(line(rest)))
          .child(h_flex().mt(2).h(LINE_PX).gap(5).items_center().text_color(t.dim)
            .when(who, (el) => el.child(div().flex_none().max_w(Math.round(room / 2)).truncate().child(ask.who)))
            .when(who && Boolean(says), (el) => el.child(div().flex_none().child("·")))
            .when(Boolean(says), (el) => el.child(div().min_w(0).truncate().text_color(words && !answer.sent ? t.foreground : t.muted).child(says))))))
      .when(open, (el) => el.child(v_flex().pl(INDENT_PX).pb(6).gap(2)
        .children(ask.options.map((option) => this.choice(t, group, ask, option, name, answer.pick === option.letter, room - LETTER_PX - GAP - 8)))
        .when(Boolean(answer.note?.trim()), (box) => box.child(div().id(`note-${name}`).px(8).pt(2).truncate().text_color(t.dim).tooltip(answer.note.trim()).child(`Your note: ${answer.note.trim().replace(/\s+/g, " ")}`)))
        // Its doc has the whole reasons, and a box for an answer that isn't one of these.
        .when(Boolean(ask.path), (box) => box.child(h_flex().id(`question-doc-${name}`).px(8).py(5).rounded(RADIUS).cursor_pointer().text_color(t.accent)
          .hover((s) => s.bg(t.hover)).active((s) => s.bg(t.selected)).tooltip("Open its doc, with the full reasons and a box for your own words").on_click(() => openDoc(ask.path))
          .child(div().w(LETTER_PX + GAP).flex_none()).child(line("Write your own in the doc").flex_1().min_w(0))))));
  }

  choice(t, group, ask, option, name, on, room) {
    const words = option.label || option.why, beside = option.recommended && (room >= TAG_BESIDE_FROM || !twoLines(words, TEXT, room - TAG_PX).rest), locked = this.answering.sending(group);
    const label = twoLines(words, TEXT, room, beside ? TAG_PX : 0), why = option.label && option.why ? twoLines(option.why, TEXT, room) : null;
    // A choice can be a whole sentence with no name, which would be a lot of bold.
    const named = (el) => (option.label ? el.font_medium() : el), full = [option.label, option.why].filter(Boolean).join(" ");
    return h_flex().id(`choice-${name}-${option.letter}`).px(7).py(4).gap(GAP).items_start().rounded(RADIUS)
      // A pick is outlined as Docs outlines it, since the fill alone is what any selected row has.
      .border_1().border_color(on ? `${t.foreground}90` : `${t.foreground}00`).when(on, (el) => el.bg(t.selected))
      .when(label.cut || Boolean(why?.cut), (el) => el.tooltip(full))
      .when(!locked, (el) => el.cursor_pointer().hover((s) => s.bg(on ? t.selected : t.hover)).active((s) => s.bg(t.selected)).on_click((_e, cx) => { this.answering.pick(group, ask, option.letter); cx.notify(); }))
      // On the line its words start, so it shares their baseline. A ring around it drew soft at this size.
      .child(line(option.letter).w(LETTER_PX).flex_none().text_color(on ? t.foreground : t.dim).when(on, (el) => el.font_semibold()))
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().gap(GAP).child(named(line(label.first)).flex_1().min_w(0)).when(beside, (el) => el.child(line("Recommended").flex_none().text_color(t.dim))))
        .when(Boolean(label.rest), (el) => el.child(named(line(label.rest))))
        .when(option.recommended && !beside, (el) => el.child(line("Recommended").text_color(t.dim)))
        .when(Boolean(why), (el) => el.child(line(why.first).text_color(t.muted)).when(Boolean(why.rest), (e) => e.child(line(why.rest).text_color(t.muted)))));
  }

  // Under a group's questions: what goes out and to whom, and the recommended choice for the rest.
  sendBar(t, group, room) {
    const { answering } = this, waiting = answering.waiting(group), left = answering.leftToRecommend(group), sending = answering.sending(group), failed = answering.failed?.group === group.id ? answering.failed.text : null;
    if (!waiting.length && !left.length && !sending && group.asks.every((ask) => answering.answer(ask).sent || !ask.options.length)) return null;
    const ids = waiting.map((ask) => `${ask.id ?? ""}${answering.answer(ask).pick ?? ""}`), to = ` to ${group.to.name}`;
    const named = `Send ${ids.join(" ")}${to}`, counted = `Send ${waiting.length === 1 ? "answer" : `${waiting.length} answers`}${to}`;
    // 22: the button's padding and border, and the bar is as wide as a row with no icon.
    const fits = (words) => !twoLines(words, TEXT, room + INDENT_PX - 22).rest;
    const label = sending ? "Sending…" : waiting.every((ask) => ask.id) && fits(named) ? named : fits(counted) ? counted : counted.slice(0, -to.length);
    const tight = !fits("Use recommended");
    return v_flex().id(`send-bar-${group.id}`).flex_none().px(8).pt(4).pb(8).gap(6)
      .child(h_flex().flex_wrap().justify_end().gap(GAP)
        .when(left.length > 0 && !sending, (el) => el.child(textButton(`recommend-${group.id}`, "Use recommended", t, () => answering.recommend(group)).when(tight, (b) => b.px(5)).tooltip("Pick the recommended choice for each question you haven't answered")))
        .when(waiting.length > 0 || sending, (el) => el.child(h_flex().id(`send-${group.id}`).h(ROW).px(11).max_w_full().items_center().rounded(RADIUS).font_medium().bg(t.solid).text_color(t.solid_foreground)
          .when(sending, (b) => b.opacity(0.6)).when(!sending, (b) => b.cursor_pointer().hover((s) => s.opacity(0.9)).active((s) => s.opacity(0.8)).on_click((_e, cx) => { cx.spawn((cx) => answering.send(group, cx)); }))
          .child(div().min_w(0).truncate().child(label))))
        .when(!waiting.length && !left.length && !sending, (el) => el.child(h_flex().h(ROW).px(11).items_center().rounded(RADIUS).font_medium().bg(t.selected).text_color(t.dim).child("Pick an answer"))))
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

const TITLES = { answer: "To answer", pipeline: "Pipeline", finished: "Finished" };
const idOf = (group, ask) => `${group.id}|${ask.boardKey ?? ask.key}`;
const keptKey = (headings, group) => [...headings, group?.id].join("|");

// An icon where a question's number would be, in the column of every other icon.
const mark = (icon) => div().flex_none().mt(2).mr(2).child(icon);
const line = (text) => div().h(LINE_PX).line_height(`${LINE_PX}px`).truncate().child(text);
// A question's number, or how many wait. On a question it takes an icon's place, where two digits
// fit, so every question's words start on one column; a third widens it.
const number = (t, n) => div().flex_none().h(LINE_PX).line_height(`${LINE_PX}px`).font_semibold().text_color(t.ansi9).child(String(n));
const asIcon = (el, n) => (String(n).length < 3 ? el.w(ICON + 2) : el.min_w(ICON + 2));

// Shows a session: its pane, or a peek at one with none.
const goTo = (address) => { const pane = agents().find((a) => a.address === address)?.pane; if (pane) run("pane.focus", { pane }); else if (address) run("terminal.peek", { terminal: address }); };
// The Docs sidebar row opens it, where the person has the page set to open.
const openDoc = (path) => run(`tc-docs.read=${path}`);
