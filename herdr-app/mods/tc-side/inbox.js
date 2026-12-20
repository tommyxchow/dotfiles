// The sidebar's Inbox, under the Docs row: the questions waiting on the person, each answered in
// place, and the docs that need them otherwise. It's always there, and says when nothing needs you.
// HQ isn't needed: with none running the questions are those in the docs live sessions wrote, and
// older docs are left to the Docs page.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { machines, readTextFile, run, settings, shared, terminals, watchFolder } from "herdr";
import { questionsOn, shortDay, unreadable } from "./asks.js";
import { Answering } from "./answering.js";
import { listedAgents, needingYou } from "./agents.js";
import { CHROME, GAP, HEADING_BOTTOM, HEADING_TOP, INDENT_PX, LINE_PX, LIST_FADE, RETRY_MS, SIDES_PX, TICK_MS, firstFew, goTo, heading, hqDir, line, loading, nameOf, railCell, userHome } from "./parts.js";
import { splitPx, toggleSidebar } from "./sidebar.js";
import { openList } from "./shared/docs-open.js";
import { hoverCard } from "./shared/hover-card.js";
import { asksNow, taskOf, NEEDS_DOCS } from "./shared/docs-page.js";
import { fadeEdges, fades } from "./shared/fade.js";
import { textPx, twoLines } from "./shared/lines.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { needsHue, wash } from "./shared/wash.js";

const TITLE = "Inbox", FOLDED = "answer.folded";
// As the Docs homepage says it.
const CLEAR = "Nothing needs you";
// The heading with the line over it, and the room under the last row, or under the heading alone, with
// the line that ends it.
const HEAD_PX = 1 + HEADING_TOP + ROW + HEADING_BOTTOM, END_PX = 8 + 1;
// The tint fades out where an Inbox with nothing in it ends, so it never reaches Spaces.
const TINT = HEAD_PX + END_PX;
// 18%: at the 8% the Docs homepage has over 170px, green over these 48 was lost on a dark sidebar.
const TINT_STRENGTH = "2e";
// The folded sidebar's one mark and the room under it, kept when there is no mark to show.
const RAIL_PX = 32;
// A choice's letter, in a column as wide as an icon so its words start where a row's would, and
// "Recommended" at the end of one, with a gap. Where the choice's name would wrap beside the tag,
// the tag leads its reason instead, so it never takes a line of its own.
const LETTER_PX = ICON, TAG_PX = textPx("Recommended", TEXT) + GAP;
// Over the first doc under the questions, which a row's measured height leaves out.
const APART = 6;

// HQ's terminal while an agent runs in it. The label outlives the session, so a shell left
// behind in that terminal doesn't count.
const isHq = (k) => k.state === "live" && k.labels?.["tc.agent"] === "hq" && Boolean(k.program?.agent);
const hqTerminal = () => terminals().find((k) => isHq(k) && !k.address.includes("/"));

export class Inbox {
  constructor(cx, persist) {
    this.persist = persist;
    this.questions = [];
    this.laid = []; // What the last draw put in the list, in order: { id, margin, group }.
    this.heights = new Map(); // A row's id -> how tall it was laid out.
    this.scroll = ScrollHandle.new();
    this.fadesDrawn = "";
    this.answering = new Answering();
    if (!persist) return;
    cx.timer.every(TICK_MS, () => { this.answering.renew(); this.answering.link(this.answers().groups); });
    cx.spawn((cx) => this.watch(cx));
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
    const read = { found: board != null, unreadable: unreadable(board) };
    if (JSON.stringify([questions, read]) === JSON.stringify([this.questions, this.board])) return;
    this.questions = questions;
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
      return { kind: "agents", says: one ? `${nameOf(one) || "An agent"} needs you` : `${needs.length} agents need you`, short: count, count: needs.length, go: one ? one.address : null };
    }
    if (older > 0 || this.board === undefined || machines().some((m) => m.layout === "loading")) return null;
    const hq = hqTerminal(), count = this.questions.length;
    if (!hq && this.board && count > 0) return { kind: "unknown", says: `HQ closed with ${count} ${count === 1 ? "question" : "questions"} open` };
    if (!this.board || this.board.unreadable || (hq && !this.board.found) || all.some((k) => isHq(k) && k.address !== hq?.address)) return { kind: "unknown", says: "Can't read HQ's questions" };
    return { kind: "clear", says: CLEAR, short: "All clear" };
  }

  // ---- how tall it is

  // What its rows need, up to half of what it and the agents list share, so neither ever pushes the
  // other out: past that its rows scroll, and the Send button stays in sight under them.
  heightNow() {
    if (this.narrow) return RAIL_PX;
    const rows = this.laid.reduce((sum, row) => sum + row.margin + (this.heights.get(row.id) ?? ROW), 0), need = Math.ceil(HEAD_PX + rows + END_PX);
    // Until the Agents part has said what there is to split, only the heading is sure to fit.
    const most = Math.floor((splitPx() ?? 0) / 2);
    this.capped = need > most;
    return Math.max(TINT, Math.min(need, most));
  }
  // Asks Herdr for that height, once for each one: from the part's timer, or after rows changed size,
  // once for all that did in one draw.
  fit() {
    if (!this.persist || this.narrow === undefined) return;
    const px = this.heightNow();
    if (px === this.asked) return;
    this.asked = px;
    run("layout.resize", { id: "inbox", px });
  }
  fitSoon(cx) {
    if (this.fitting) return;
    this.fitting = true;
    cx.timer.after(0, () => { this.fitting = false; this.fit(); });
  }
  // Each row is drawn through here, which notes what it is and how tall it comes out.
  lay(id, el, { margin = 0, group = null } = {}) {
    this.laid.push({ id, margin, group });
    return el.on_size_change((size, cx) => { this.heights.set(id, size.height / (settings().zoom ?? 1)); this.fitSoon(cx); this.moved(cx); });
  }

  // The group whose Send button is past the edge, once something in it is picked. With picks for two
  // sessions, the one whose question is open.
  below() {
    if (!this.capped || !this.room) return null;
    const { answering } = this, waits = (group) => answering.waiting(group).length > 0 || answering.sending(group) || answering.failed?.group === group.id;
    // A pixel of give, since sizes come back rounded at a zoom like 110%. While more sits under it,
    // the list's last stretch is faded, and a faded button looks off.
    const end = this.scroll.offset().y + this.room + 1;
    let at = 0;
    const placed = this.laid.map((row) => ({ ...row, end: (at += (this.heights.get(row.id) ?? ROW) + row.margin) }));
    const bars = placed.filter((row) => row.group && waits(row.group) && row.end > end - (at > end ? LIST_FADE : 0));
    return (bars.find(({ group }) => answering.opened?.startsWith(`${group.id}|`)) ?? bars[0])?.group ?? null;
  }
  edges() { return this.capped ? fadeEdges(this.scroll) : ""; }
  // Redraws only when an edge's fade or what is kept there changes, not on every wheel step.
  // The folded sidebar has neither.
  moved(cx) { if (!this.narrow && (this.edges() !== this.fadesDrawn || this.below()?.id !== this.kept)) cx.notify(); }

  // Scrolls to the question just opened: to its end and then back to its start, so one taller than
  // the list starts at its top.
  scrollTo(cx) {
    const at = this.laid.findIndex((row) => row.id === this.reveal);
    this.reveal = null;
    if (at < 0) return;
    this.scroll.scroll_to_item(at);
    // A request runs after layout, and only the last one made before it.
    cx.timer.after(50, (cx) => { this.scroll.scroll_to_item(at); cx.notify(); });
  }

  // ---- drawing

  render(t, narrow, width, cx) {
    this.narrow = narrow;
    const part = v_flex().id("sheet-inbox-part").size_full().min_h(0).text_size(TEXT);
    if (narrow) {
      const mark = this.rail(t);
      return part.items_center().when(Boolean(mark), (el) => el.child(mark));
    }
    const rows = this.rows(t, width);
    if (this.reveal) this.scrollTo(cx);
    const group = this.below();
    this.kept = group?.id;
    return part.border_b(1).border_color(t.border).child(this.rule(t)).child(this.heading(t, width))
      .child(v_flex().id("inbox-room").flex_1().min_h(0).on_size_change((size, cx) => { this.room = size.height / (settings().zoom ?? 1); this.moved(cx); })
        .child(div().relative().flex_1().min_h(0)
          .child(v_flex().id("inbox-list").size_full().px(8).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll).on_scroll_wheel((_e, cx) => this.moved(cx)).children(rows))
          .children(fades(t.chrome, this.fadesDrawn = this.edges(), LIST_FADE)))
        .when(Boolean(group), (el) => el.child(this.sendBar(t, group, width - SIDES_PX - INDENT_PX).px(16).pt(6).border_t(1).border_color(t.border))));
  }

  // The folded sidebar's mark: how many wait on an answer, else how many agents need you, or a check
  // once nothing does.
  rail(t) {
    const answers = this.answers(), names = [...answers.waiting.map((ask) => ask.title), ...answers.docs.map((doc) => doc.title)];
    const open = () => { localStorage.setItem(FOLDED, "false"); toggleSidebar(); };
    if (names.length) return railCell(t, "answer-count", `${TITLE}: ${firstFew(names)}`, open, number(t, names.length));
    const quiet = this.quiet(answers);
    if (quiet?.kind === "agents") return railCell(t, "answer-agents", `${TITLE}: ${quiet.says}`, open, number(t, quiet.count));
    return quiet?.kind === "clear" ? railCell(t, "answer-clear", CLEAR, open, svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2)) : null;
  }

  folded() { const { groups, docs, older } = this.answers(); return groups.length + docs.length + older > 0 && localStorage.getItem(FOLDED) === "true"; }

  rows(t, width) {
    this.laid = [];
    if (this.folded()) return [];
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX, { groups, docs, older } = this.answers(), row = (id, el, more) => el && this.lay(id, el, more);
    return [
      ...groups.flatMap((group) => [...group.asks.map((ask) => row(idOf(group, ask), this.question(t, group, ask, room))), row(`send ${group.id}`, this.sendBar(t, group, room), { group })]).filter(Boolean),
      ...docs.map((doc, i) => { const apart = i === 0 && groups.length > 0; return row(`doc ${doc.path}`, this.doc(t, doc, now, apart), { margin: apart ? APART : 0 }); }),
      ...(older ? [row("older", this.older(t, older))] : []),
    ];
  }

  // The line over it carries a tint down behind its heading, as the Docs homepage has behind its
  // own: red while something needs you, green when all is clear, and none while neither is known.
  rule(t) {
    const answers = this.answers(), kind = this.quiet(answers)?.kind, needs = answers.open > 0 || kind === "agents";
    const line = div().id("rule-answer").flex_none().h(1).bg(t.border);
    return needs || kind === "clear" ? line.relative().child(wash(needsHue(t, needs), TINT, TINT_STRENGTH)) : line;
  }

  heading(t, width) {
    const answers = this.answers(), { groups, docs, older, open } = answers, quiet = this.quiet(answers), closed = this.folded();
    const fold = groups.length + docs.length + older > 0 ? (cx) => { localStorage.setItem(FOLDED, String(!closed)); cx.notify(); } : null;
    return heading(t, "answer", TITLE, { count: open, color: t.ansi9, closed, onClick: fold ?? (quiet?.go ? () => goTo(quiet.go) : null), extra: quiet && this.quietLine(t, quiet, width), end: [closed ? null : this.recommendAll(t, groups, open, width - SIDES_PX)] })
      .mx(8).mt(HEADING_TOP).mb(HEADING_BOTTOM);
  }

  // In the count's place, shorter on a narrow sidebar.
  quietLine(t, { kind, says, short, go }, width) {
    const clear = kind === "clear", room = width - SIDES_PX - GAP - (clear ? ICON + 4 : 0);
    const fits = !twoLines(`${TITLE} ${says}`, TEXT, room).rest, words = fits ? says : short ?? says;
    return h_flex().id("inbox-quiet").min_w(0).gap(4).items_center().font_normal().when(!fits, (el) => el.tooltip(says))
      // It goes to the agent even where a click on the rest of the heading folds the rows.
      .when(Boolean(go), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); goTo(go); }))
      .when(clear, (el) => el.child(svg(`${CHROME}/check.svg`).size(ICON).flex_none().text_color(t.ansi2)))
      .child(div().min_w(0).truncate().text_color(clear ? t.muted : kind === "agents" ? t.ansi9 : t.dim).child(words));
  }

  // What "g" is in chat: it picks the recommended choice wherever there's no answer yet, and each
  // group's button then names what goes out. In the heading, whose right side is free.
  recommendAll(t, groups, open, room) {
    const left = groups.filter((group) => !this.answering.sending(group)).map((group) => [group, this.answering.leftToRecommend(group)]).filter(([, asks]) => asks.length), asks = left.flatMap(([, some]) => some);
    if (!asks.length) return null;
    const fits = (label) => !twoLines(`${TITLE} ${open} ${label}`, TEXT, room - 2 * GAP).rest;
    const label = (asks.length > 1 ? ["Use all recommended", "Use recommended"] : ["Use recommended"]).find(fits) ?? (asks.length > 1 ? "Use all" : "Use pick");
    const picks = asks.map((ask) => `${ask.id ?? ""}${ask.options.find((o) => o.recommended).letter}`).join(" ");
    return h_flex().id("recommend-all").h(ROW - 4).px(6).mx(-6).flex_none().items_center().rounded(RADIUS).cursor_pointer().font_normal().text_color(t.muted)
      .hover((s) => s.bg(t.selected).text_color(t.foreground)).active((s) => s.opacity(0.8)).tooltip(`Pick ${picks}. Nothing goes out until you press Send.`)
      .on_click((_e, cx) => { cx.stop_propagation(); for (const [group] of left) this.answering.recommend(group); cx.notify(); }).child(label);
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
      if (can) { answering.opened = open ? null : id; if (!open) this.reveal = id; cx.notify(); return; }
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
}

const idOf = (group, ask) => `${group.id}|${ask.boardKey ?? ask.key}`;
// A choice's whole reason, where its first sentence isn't all of it.
const whole = (option) => option.more ?? option.why;
// An icon where a question's number would be, in the column of every other icon.
const mark = (icon) => div().flex_none().mt(2).mr(2).child(icon);
// A question's number, or how many wait. On a question it takes an icon's place, where two digits
// fit, so every question's words start on one column; a third widens it. The widest two run a
// pixel over, into the gap, so they're kept on one line.
const number = (t, n, color = t.ansi9) => div().flex_none().whitespace_nowrap().h(LINE_PX).line_height(`${LINE_PX}px`).font_semibold().text_color(color).child(String(n));
const asIcon = (el, n) => (String(n).length < 3 ? el.w(ICON + 2) : el.min_w(ICON + 2));
// The Docs sidebar row opens it, where the person has the page set to open.
const openDoc = (path) => run(`tc-docs.read=${path}`);
