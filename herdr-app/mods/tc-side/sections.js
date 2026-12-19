// The two sections under the agents: To answer, with the questions waiting on the person, each
// answered in place, and the docs that need them otherwise; and Finished, with the last few
// sessions that ended. Neither needs HQ: with none running the questions are those in the docs
// live sessions wrote, and older docs are left to the Docs page, and the sessions are the ones this sidebar saw end. A section with
// nothing in it isn't drawn.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, home, machines, readTextFile, run, shared, terminals, watchFolder } from "herdr";
import * as fs from "fs/promises";
import { SHOWN, archived, endedSessions, finishedList, outcome, questionsOn, shortDay } from "./asks.js";
import { Answering } from "./answering.js";
import { twoLines } from "./lines.js";
import { iconButton, textButton } from "./shared/buttons.js";
import { asksNow, taskOf, NEEDS_DOCS } from "./shared/docs-page.js";
import { figures } from "./shared/figures.js";
import { TEXT, ROW, RADIUS, ICON, edge } from "./shared/look.js";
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
// A choice's letter in its circle, as tall as the line it starts, and "Recommended" at the end of
// one, with a gap. With less room than this the tag goes under the choice, which would
// otherwise break after a word or two.
const LETTER_PX = LINE_PX, TAG_PX = 92, TAG_BESIDE_FROM = 200;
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
    this.answering = new Answering();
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
  // that ask something no question here does. `open` is how many of them still wait.
  answers() {
    const hq = hqTerminal(), questions = hq ? this.questions : [];
    const groups = this.answering.groups(questions, hq && { address: hq.address, name: nameOf(hq) });
    const asked = new Set(groups.flatMap((group) => group.asks.map((ask) => ask.path)));
    const docs = (shared(NEEDS_DOCS) ?? []).filter((doc) => asksNow(doc.at) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups)));
    const waiting = groups.flatMap((group) => group.asks).filter((ask) => !this.answering.answer(ask).sent);
    return { groups, docs, waiting, open: waiting.length + docs.length };
  }

  // The folded sidebar's To answer: its count, like a question's number. Finished has nothing
  // there, since nothing in it waits on anyone.
  railCount(t, open) {
    const { waiting, docs } = this.answers(), all = [...waiting.map((ask) => ask.title), ...docs.map((doc) => doc.title)];
    if (!all.length) return null;
    // Three name what it is without a tooltip taller than the rail's rows.
    const named = all.slice(0, 3).join(", "), more = all.length > 3 ? `, and ${all.length - 3} more` : "";
    return v_flex().flex_none().items_center().child(div().w(20).h(1).my(6).bg(t.border))
      .child(h_flex().id("answer-count").w(36).h(26).items_center().justify_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip(`To answer: ${named}${more}`).on_click((_e, cx) => { localStorage.setItem("answer.folded", "false"); open(cx); })
        .child(tile(t, all.length)));
  }

  // How many of `rows` To answer takes, its line and heading included, so the list can scroll to its end.
  answerRows(t, width) { return this.toAnswer(t, width).length; }

  toAnswer(t, width) {
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX, { groups, docs, open } = this.answers(), any = groups.length + docs.length > 0;
    return this.section(t, "answer", "To answer", any, open, t.ansi9, () => [
      ...groups.flatMap((group) => [...group.asks.map((ask) => this.question(t, group, ask, room)), this.sendBar(t, group, room)]).filter(Boolean),
      ...docs.map((doc, i) => this.doc(t, doc, now, i === 0 && groups.length > 0)),
    ]);
  }

  rows(t, width) {
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX;
    const finished = finishedList(this.reports, this.ended().ended, now);
    return [
      ...this.toAnswer(t, width),
      ...this.section(t, "finished", "Finished", finished.length > 0, finished.length, t.dim, () => finished.map((f) => this.finished(t, f, now, room))),
    ];
  }

  // A heading like the Agents one, under a line the sidebar's full width, that folds its rows.
  section(t, id, label, any, count, color, rows) {
    if (!any) return [];
    const key = `${id}.folded`, folded = localStorage.getItem(key) === "true";
    return [
      div().id(`rule-${id}`).flex_none().h(1).mx(-8).mt(10).bg(t.border),
      h_flex().id(`section-${id}`).mt(8).mb(2).h(ROW).px(8).gap(6).flex_none().items_center().rounded(RADIUS).font_medium().text_color(t.dim)
        .hover((s) => s.bg(t.hover)).cursor_pointer()
        .on_click((_e, cx) => { localStorage.setItem(key, String(!folded)); cx.notify(); })
        .child(label).when(count > 0, (el) => el.child(div().text_color(color).child(figures(count, TEXT)))).child(div().flex_1())
        .when(folded, (el) => el.child(svg(`${CHROME}/chevron-right.svg`).size(ICON))),
      ...(folded ? [] : rows()),
    ];
  }

  // Opens in place to its choices, one question at a time. One whose choices can't be read opens
  // its doc, or goes to HQ, where the answer is typed.
  question(t, group, ask, room) {
    const { answering } = this, id = `${group.id}|${ask.boardKey ?? ask.key}`, name = ask.boardKey ? ask.id : `${group.id}-${ask.key}`, answer = answering.answer(ask), can = ask.options.length > 0, open = can && answering.opened === id;
    // Open, its doc's button takes a row's height off the right, 7 of it past the edge, and the gap.
    const toDoc = open && Boolean(ask.path), { first, rest, cut } = twoLines(ask.title, TEXT, room - (toDoc ? ROW - 7 + 6 : 0));
    const said = (letter) => { const o = ask.options.find((option) => option.letter === letter); return `${ask.id ?? ""}${letter}${o?.label ? `, ${o.label}` : ""}`; };
    const pick = ask.options.find((o) => o.recommended), words = answer.pick ? said(answer.pick) : answer.note?.trim();
    const says = answer.sent ? `Sent ${words}` : words || (pick && `pick ${said(pick.letter)}`);
    const click = (cx) => {
      if (can) { answering.opened = open ? null : id; cx.notify(); return; }
      const pane = agents().find((a) => a.address === group.to.address)?.pane;
      if (ask.path) openDoc(ask.path); else if (pane) run("pane.focus", { pane });
    };
    return v_flex().id(`question-${name}`).flex_none()
      .child(h_flex().id(`question-row-${name}`).px(8).pt(7).pb(open ? 4 : 8).gap(6).items_start().rounded(RADIUS).cursor_pointer()
        .hover((s) => s.bg(t.hover)).tooltip(`${cut ? `${ask.title}. ` : ""}${can ? (open ? "Hide the choices" : "Show the choices") : ask.path ? "Open its doc" : "Go to HQ"}`)
        .on_click((_e, cx) => click(cx))
        .child(answer.sent ? mark(svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2)) : ask.id ? tile(t, ask.id).ml(-2) : mark(svg("mods/tc-docs/file-text.svg").size(ICON).text_color(t.accent)))
        .child(v_flex().flex_1().min_w(0).when(Boolean(answer.sent), (el) => el.text_color(t.muted))
          .child(line(first)).when(Boolean(rest), (el) => el.child(line(rest)))
          .child(h_flex().mt(2).h(LINE_PX).gap(5).items_center().text_color(t.dim)
            .child(div().flex_none().max_w(Math.round(room / 2)).truncate().child(ask.who))
            .when(Boolean(says), (el) => el.child(div().flex_none().child("·")).child(div().min_w(0).truncate().text_color(words && !answer.sent ? t.foreground : t.muted).child(says)))))
        // Its doc has the whole reasons, and a box for an answer in your own words.
        .when(toDoc, (el) => el.child(div().flex_none().mt(-5).mr(-7).child(iconButton(`question-doc-${name}`, "mods/tc-docs/file-text.svg", true, t, (cx) => { cx.stop_propagation(); openDoc(ask.path); }, "Open its doc")))))
      .when(open, (el) => el.child(v_flex().pl(INDENT_PX).pb(6).gap(2)
        .children(ask.options.map((option) => this.choice(t, group, ask, option, name, answer.pick === option.letter, room - LETTER_PX - GAP - 8)))
        .when(Boolean(answer.note?.trim()), (box) => box.child(div().id(`note-${name}`).px(8).pt(2).truncate().text_color(t.dim).tooltip(answer.note.trim()).child(`Your note: ${answer.note.trim().replace(/\s+/g, " ")}`)))));
  }

  choice(t, group, ask, option, name, on, room) {
    const beside = option.recommended && room >= TAG_BESIDE_FROM, locked = this.answering.sending(group);
    const label = twoLines(option.label || option.why, TEXT, room, beside ? TAG_PX : 0), why = option.label && option.why ? twoLines(option.why, TEXT, room) : null;
    // A choice can be a whole sentence with no name, which would be a lot of bold.
    const named = (el) => (option.label ? el.font_medium() : el), full = [option.label, option.why].filter(Boolean).join(" ");
    return h_flex().id(`choice-${name}-${option.letter}`).px(8).py(5).gap(GAP).items_start().rounded(RADIUS).when(on, (el) => el.bg(t.selected))
      .when(label.cut || Boolean(why?.cut), (el) => el.tooltip(full))
      .when(!locked, (el) => el.cursor_pointer().hover((s) => s.bg(on ? t.selected : t.hover)).active((s) => s.bg(t.selected)).on_click((_e, cx) => { this.answering.pick(group, ask, option.letter); cx.notify(); }))
      .child(h_flex().size(LETTER_PX).flex_none().items_center().justify_center().rounded_full().text_size(TEXT).line_height(1).font_medium()
        .when(on, (el) => el.bg(t.solid).text_color(t.solid_foreground)).when(!on, (el) => el.border_1().border_color(edge(t)).text_color(t.muted)).child(option.letter))
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().gap(GAP).child(named(line(label.first)).flex_1().min_w(0)).when(beside, (el) => el.child(div().flex_none().text_color(t.dim).child("Recommended"))))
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
    // 22: the button's padding and border.
    const label = sending ? "Sending…" : waiting.every((ask) => ask.id) && !twoLines(named, TEXT, room - 22).rest ? named : counted;
    return v_flex().id(`send-bar-${group.id}`).flex_none().px(8).pt(4).pb(8).gap(6)
      .child(h_flex().flex_wrap().justify_end().gap(GAP)
        .when(left.length > 0 && !sending, (el) => el.child(textButton(`recommend-${group.id}`, "Use recommended", t, () => answering.recommend(group)).tooltip("Pick the recommended choice for each question you haven't answered")))
        .when(waiting.length > 0 || sending, (el) => el.child(h_flex().id(`send-${group.id}`).h(ROW).px(11).max_w_full().items_center().rounded(RADIUS).font_medium().bg(t.solid).text_color(t.solid_foreground)
          .when(sending, (b) => b.opacity(0.6)).when(!sending, (b) => b.cursor_pointer().hover((s) => s.opacity(0.9)).active((s) => s.opacity(0.8)).on_click((_e, cx) => { cx.spawn((cx) => answering.send(group, cx)); }))
          .child(div().min_w(0).truncate().child(label))))
        .when(!waiting.length && !left.length && !sending, (el) => el.child(h_flex().h(ROW).px(11).items_center().rounded(RADIUS).font_medium().bg(t.selected).text_color(t.dim).child("Pick an answer"))))
      .when(Boolean(failed), (el) => el.child(div().id(`send-failed-${group.id}`).text_color(t.ansi9).line_height(`${LINE_PX}px`).child(failed)));
  }

  doc(t, doc, now, apart) {
    return h_flex().id(`needs-${doc.path}`).h(ROW).px(8).gap(GAP).when(apart, (el) => el.mt(6)).flex_none().items_center().rounded(RADIUS).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(`${doc.title}. ${doc.ask}`).on_click(() => openDoc(doc.path))
      .child(svg("mods/tc-docs/file-text.svg").size(ICON).flex_none().text_color(t.accent))
      .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(doc.title))
      .child(div().flex_none().text_color(t.dim).child(shortDay(doc.at, now)));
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

// An icon where a question's number would be, in the column of every other icon.
const mark = (icon) => div().flex_none().mt(2).mr(2).child(icon);
const line = (text) => div().h(LINE_PX).line_height(`${LINE_PX}px`).truncate().child(text);
// Two digits fit its 18px, so every question's words start on one column; a third widens it.
const tile = (t, number) => h_flex().h(18).min_w(18).when(String(number).length > 2, (el) => el.px(2)).flex_none().items_center().justify_center().rounded(5).bg(`${t.blocked}26`)
  .text_size(TEXT).font_semibold().text_color(t.ansi9).child(String(number));

// The Docs sidebar row opens it, where the person has the page set to open.
const openDoc = (path) => run(`tc-docs.read=${path}`);
