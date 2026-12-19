// The two sections under the agents: To answer, with an HQ session's open questions and the
// docs that need the person, and Finished, with the last few sessions that ended. Neither
// needs HQ: with none running there are no questions, and the sessions are the ones this
// sidebar saw end. A section with nothing in it isn't drawn.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, home, machines, readTextFile, run, shared, terminals, watchFolder } from "herdr";
import * as fs from "fs/promises";
import { SHOWN, archived, endedSessions, finishedList, outcome, questionsOn, shortDay } from "./asks.js";
import { twoLines } from "./lines.js";
import { DOC_FOLDERS, NEEDS_DOCS } from "./shared/docs-page.js";
import { figures } from "./shared/figures.js";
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
    if (!persist) return;
    this.track(cx);
    cx.timer.every(TICK_MS, (cx) => this.track(cx));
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
    cx.notify();
  }

  async onDocsPage(path) {
    if (!DOC_FOLDERS.some((folder) => path.slice(0, path.lastIndexOf("/")) === `${userHome()}/${folder}`)) return false;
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

  // What waits on the person: HQ's questions, and the docs none of them names.
  answers() {
    const hq = hqTerminal(), questions = hq ? this.questions : [];
    const asked = new Set(questions.map((q) => q.doc));
    return { hq, questions, docs: (shared(NEEDS_DOCS) ?? []).filter((doc) => !asked.has(doc.path)) };
  }

  // The folded sidebar's To answer: its count, like a question's number. Finished has nothing
  // there, since nothing in it waits on anyone.
  railCount(t, open) {
    const { questions, docs } = this.answers(), all = [...questions.map((q) => q.text), ...docs.map((doc) => doc.title)];
    if (!all.length) return null;
    // Three name what it is without a tooltip taller than the rail's rows.
    const named = all.slice(0, 3).join(", "), more = all.length > 3 ? `, and ${all.length - 3} more` : "";
    return v_flex().flex_none().items_center().child(div().w(20).h(1).my(6).bg(t.border))
      .child(h_flex().id("answer-count").w(36).h(26).items_center().justify_center().rounded(6).cursor_pointer().hover((s) => s.bg(t.hover))
        .tooltip(`To answer: ${named}${more}`).on_click((_e, cx) => { localStorage.setItem("answer.folded", "false"); open(cx); })
        .child(tile(t, all.length)));
  }

  // How many of `rows` To answer takes, its line and heading included, so the list can scroll to its end.
  answerRows() {
    const { questions, docs } = this.answers(), count = questions.length + docs.length;
    return count ? 2 + count : 0;
  }

  rows(t, width) {
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX;
    const { hq, questions, docs } = this.answers();
    const finished = finishedList(this.reports, this.ended().ended, now);
    return [
      ...this.section(t, "answer", "To answer", questions.length + docs.length, t.ansi9, () => [
        ...questions.map((q) => this.question(t, q, hq, room)),
        ...docs.map((doc, i) => this.doc(t, doc, now, i === 0 && questions.length > 0)),
      ]),
      ...this.section(t, "finished", "Finished", finished.length, t.dim, () => finished.map((f) => this.finished(t, f, now, room))),
    ];
  }

  // A heading like the Agents one, under a line the sidebar's full width, that folds its rows.
  section(t, id, label, count, color, rows) {
    if (!count) return [];
    const key = `${id}.folded`, folded = localStorage.getItem(key) === "true";
    return [
      div().id(`rule-${id}`).flex_none().h(1).mx(-8).mt(10).bg(t.border),
      h_flex().id(`section-${id}`).mt(8).mb(2).h(ROW).px(8).gap(6).flex_none().items_center().rounded(RADIUS).font_medium().text_color(t.dim)
        .hover((s) => s.bg(t.hover)).cursor_pointer()
        .on_click((_e, cx) => { localStorage.setItem(key, String(!folded)); cx.notify(); })
        .child(label).child(div().text_color(color).child(figures(count, TEXT))).child(div().flex_1())
        .when(folded, (el) => el.child(svg(`${CHROME}/chevron-right.svg`).size(ICON))),
      ...(folded ? [] : rows()),
    ];
  }

  // Opens its doc when it names one, and otherwise goes to HQ, where the answer is typed.
  question(t, q, hq, room) {
    const pane = agents().find((a) => a.address === hq.address)?.pane;
    const { first, rest, cut } = twoLines(q.text, TEXT, room);
    return h_flex().id(`question-${q.number}`).px(8).pt(7).pb(8).gap(6).flex_none().items_start().rounded(RADIUS).cursor_pointer()
      .hover((s) => s.bg(t.hover)).tooltip(`${cut ? `${q.text}. ` : ""}${q.doc ? "Open its doc" : "Go to HQ"}`)
      .on_click(() => { if (q.doc) openDoc(q.doc); else if (pane) run("pane.focus", { pane }); })
      .child(tile(t, q.number).ml(-2))
      .child(v_flex().flex_1().min_w(0)
        .child(line(first)).when(Boolean(rest), (el) => el.child(line(rest)))
        .child(h_flex().mt(2).h(LINE_PX).gap(5).items_center().text_color(t.dim)
          .child(div().flex_none().child(q.who))
          .when(Boolean(q.pick), (el) => el.child(div().flex_none().child("·")).child(div().min_w(0).truncate().text_color(t.muted).child(`pick ${q.pick}`)))));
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

const line = (text) => div().h(LINE_PX).line_height(`${LINE_PX}px`).truncate().child(text);
// Two digits fit its 18px, so every question's words start on one column; a third widens it.
const tile = (t, number) => h_flex().h(18).min_w(18).when(String(number).length > 2, (el) => el.px(2)).flex_none().items_center().justify_center().rounded(5).bg(`${t.blocked}26`)
  .text_size(TEXT).font_semibold().text_color(t.ansi9).child(String(number));

// The Docs sidebar row opens it, where the person has the page set to open.
const openDoc = (path) => run(`tc-docs.read=${path}`);
