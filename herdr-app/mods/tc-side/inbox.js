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
import { CHROME, GAP, HEADING_BOTTOM, HEADING_TOP, INDENT_PX, LINE_PX, LIST_FADE, RETRY_MS, SIDES_PX, TICK_MS, firstFew, goTo, heading, hqDir, isHq, line, loading, nameOf, railCell, sayOf, userHome } from "./parts.js";
import { splitPx, toggleSidebar } from "./sidebar.js";
import { openList } from "./shared/docs-open.js";
import { HoverCards } from "./shared/hover-card.js";
import { asksNow, taskOf, DOC_QUESTIONS, NEEDS_DOCS } from "./shared/docs-page.js";
import { LogReader } from "./shared/activity-view.js";
import { answersOf } from "./shared/activity.js";
import { answersTo } from "./shared/doc-answers.js";
import { afterScroll, fadeEdges, fades } from "./shared/fade.js";
import { textPx, twoLines } from "./shared/lines.js";
import { PLAN_LABEL, labelPath } from "./shared/plan-file.js";
import { TEXT, ROW, RADIUS, ICON } from "./shared/look.js";
import { NO_FILL, PICK, lights } from "./shared/motion.js";
import { needsHue, wash } from "./shared/wash.js";
import { stateMark } from "./shared/work-states.js";

const TITLE = "Inbox", FOLDED = "answer.folded";
// As the Docs homepage says it.
const CLEAR = "Nothing needs you";
// The heading with the line over it, and the room under the last row, or under the heading alone, with
// the line that ends it.
const HEAD_PX = 1 + HEADING_TOP + ROW + HEADING_BOTTOM, END_PX = 8 + 1;
// The tint fades out where an Inbox with nothing in it ends, so it never reaches Spaces. Over rows it
// ends with the heading, where the list's own fade would cut it off.
const TINT = HEAD_PX + END_PX;
// 18%: at the 8% the Docs homepage has over 170px, green over these 48 was lost on a dark sidebar.
const TINT_STRENGTH = "2e";
// The folded sidebar's one mark and the room under it, kept when there is no mark to show.
const RAIL_PX = 32;
// A choice's letter, in a column as wide as an icon so its words start where a row's would, and
// "Recommended" at the end of one, with a gap. Where the choice's name would wrap beside the tag,
// the tag leads its reason instead, so it never takes a line of its own.
// What a question's row and the parts of it are named after.
const nameOfAsk = (group, ask) => (ask.boardKey ? ask.id : `${group.id}-${ask.key}`);
const OWN_WORDS = ["Open the doc to write your own", "Write your own"], BUTTON_PX = 22; // A button's sides.
const LETTER_PX = ICON, TAG_PX = textPx("Recommended", TEXT) + GAP, LINK_SIDES = 16 + LETTER_PX + GAP;
// Over the first doc under the questions and the line that says HQ holds, which a row's measured height leaves out.
const APART = 6;

const isRemote = (k) => k.address.includes("/");
const hqTerminal = () => terminals().find((k) => isHq(k) && !isRemote(k));

export class Inbox {
  constructor(cx, persist) {
    this.persist = persist;
    this.cards = new HoverCards();
    this.questions = [];
    this.laid = []; // What the last draw put in the list, in order: { id, margin, group }.
    this.heights = new Map(); // A row's id -> how tall it was laid out.
    this.scroll = ScrollHandle.new();
    this.fadesDrawn = "";
    this.answering = new Answering();
    this.holding = null; // Until when HQ starts nothing new, in its words.
    if (!persist) return;
    cx.timer.every(TICK_MS, () => { this.answering.renew(); const { groups } = this.answers(); this.answering.link(groups); this.answering.follow(groups); });
    cx.spawn((cx) => this.watch(cx));
    // Today's answers and, after midnight, yesterday's last ones.
    this.typed = new LogReader(1);
    cx.spawn((cx) => this.typed.watch(cx, async () => { this.heard = answersOf(await this.typed.lines()); this.hear(); }));
  }

  async load(cx) {
    // The watcher and a retry can each be reading. A read that began before another one has
    // nothing newer to say, so it's dropped rather than undoing the newer one and its picks.
    const turn = this.loads = (this.loads ?? 0) + 1, stale = () => turn !== this.loads;
    // Null is no board at all, which is fine without HQ. One that can't be read says nothing new, so
    // the questions stay as they were until it can.
    const board = await readTextFile(`${hqDir()}/board.md`).catch(() => undefined);
    if (stale()) return;
    if (board === undefined) {
      this.board = null;
      cx.timer.after(TICK_MS, (cx) => cx.spawn((cx) => this.load(cx)));
      return cx.notify();
    }
    const questions = questionsOn(board, userHome());
    const holding = heldFor(await readTextFile(`${hqDir()}/holding`).catch(() => null));
    if (stale()) return;
    if (holding !== this.holding) { this.holding = holding; cx.notify(); }
    // A question opens its doc only when the Docs page has it.
    for (const q of questions) if (q.doc && !(await this.onDocsPage(q.doc))) q.doc = null;
    if (stale()) return;
    const read = { found: board != null, unreadable: unreadable(board) };
    if (JSON.stringify([questions, read]) === JSON.stringify([this.questions, this.board])) return;
    this.questions = questions;
    this.board = read;
    if (board != null) this.answering.forget(questions);
    this.hear();
    cx.notify();
  }

  // Answers typed in chat. One to a question on HQ's board can only be taken once that has been read.
  // What is taken goes in the shared state, which draws this again.
  hear() {
    if (this.heard && this.board !== undefined) this.answering.hear(this.heard, this.answers().groups);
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

  // What waits on the person: the agents stopped on a prompt, the questions, in groups that each go to
  // one session, and the docs that ask something no question here does. `open` is how many of them
  // still wait, and `older` how many more docs do that were last saved before yesterday. `only` is the
  // one agent when nothing else is open, which the heading has room for.
  answers() {
    const hq = hqTerminal(), questions = hq ? this.questions : [];
    const groups = this.answering.groups(questions, hq && { address: hq.address, name: nameOf(hq) });
    const asked = new Set(groups.flatMap((group) => group.asks.map((ask) => ask.path)));
    const needs = shared(NEEDS_DOCS) ?? [], docs = needs.filter((doc) => asksNow(doc.at) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups)));
    const older = needs.filter((doc) => !asksNow(doc.at) && (!asked.has(doc.path) || this.answering.asksMore(doc.path, groups))).length;
    const waiting = groups.flatMap((group) => group.asks).filter((ask) => !this.answering.answer(ask).sent);
    const all = loading() ? [] : terminals(), needing = new Set(needingYou(listedAgents(all), all));
    const stopped = all.filter((k) => needing.has(k.address)).map((k) => ({ address: k.address, name: nameOf(k) || "An agent", says: sayOf(k)?.replace(/\s+/g, " ") }));
    const open = stopped.length + waiting.length + docs.length, only = open === 1 ? stopped[0] : undefined;
    return { stopped: only ? [] : stopped, only, groups, docs, older, waiting, open };
  }

  // What Inbox says beside its name instead of a count: { kind, says, or, go }, where `or` has shorter
  // words for a narrow sidebar.
  //   agent     one agent stopped on a prompt, with what it asks, and nothing else open
  //   clear     nothing is asked of you anywhere, not even by an older doc
  //   unknown   a board this sidebar can't read may be asking, so it isn't called clear
  // Null while Herdr starts, and with older docs, which have a line of their own. A machine that's
  // offline doesn't count, or one that stays off would hide the answer for good.
  quiet({ open, older, only }) {
    if (only) return { kind: "agent", says: only.says ? `${only.name}: ${only.says}` : `${only.name} needs you`, or: [`${only.name} needs you`, "1 needs you"], go: only.address };
    if (open > 0 || loading()) return null;
    const all = terminals();
    if (older > 0 || this.board === undefined || machines().some((m) => m.layout === "loading")) return null;
    const hq = hqTerminal(), count = this.questions.length;
    if (!hq && this.board && count > 0) return { kind: "unknown", says: `HQ closed with ${count} ${count === 1 ? "question" : "questions"} open` };
    if (!this.board || this.board.unreadable || (hq && !this.board.found) || all.some((k) => isHq(k) && k.address !== hq?.address)) return { kind: "unknown", says: "Can't read HQ's questions" };
    return { kind: "clear", says: CLEAR, or: ["All clear"] };
  }

  // The same for the Home page (shared/home-data.js), which has a card for each. Null until HQ's board was read.
  forHome() {
    if (loading() || this.board === undefined) return null;
    const answers = this.answers(), { stopped, only, waiting, docs, open, older } = answers, titles = new Map([...(shared(DOC_QUESTIONS) ?? []), ...(shared(NEEDS_DOCS) ?? [])].map((doc) => [doc.path, doc.title]));
    const quiet = this.quiet(answers);
    return {
      open, older, quiet: quiet && quiet.kind !== "agent" ? { kind: quiet.kind, says: quiet.says } : null,
      items: [
        ...[only, ...stopped].filter(Boolean).map(({ address, name, says }) => ({ id: `agent ${address}`, kind: "agent", title: says || `${name} needs you`, from: name, address })),
        ...waiting.map((ask) => ({ id: `question ${ask.boardKey ?? `${ask.path}#${ask.key}`}`, kind: "question", number: ask.id ?? null, title: ask.title, from: ask.who || null, doc: titles.get(ask.path) ?? null, path: ask.path ?? null, question: ask.path ? String(ask.id ?? ask.key) : null, address: hqTerminal()?.address ?? null })),
        ...docs.map((doc) => ({ id: `doc ${doc.path}`, kind: "doc", title: doc.ask.replaceAll("`", ""), from: null, doc: doc.title, at: doc.at, path: doc.path })),
      ],
    };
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
  // Each row is drawn through here, which notes what it is and how tall it comes out. Herdr says a size
  // only when it changes, by the element's own id, so `id` has to change exactly when that one does: a
  // question HQ reworded, noted under its words, had no height and was cut off after its first line.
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
    // With the next row in sight too, its last choice is clear of the fade at the edge.
    this.scroll.scroll_to_item(Math.min(at + 1, this.laid.length - 1));
    // A request runs after layout, and only the last one made before it.
    cx.timer.after(50, (cx) => { this.scroll.scroll_to_item(at); cx.notify(); });
  }

  // ---- drawing

  render(t, narrow, width, cx) {
    this.narrow = narrow;
    const part = v_flex().id("sheet-inbox-part").size_full().min_h(0).text_size(TEXT);
    if (narrow) {
      const mark = this.rail(t);
      return part.border_b(1).border_color(t.border).items_center().when(Boolean(mark), (el) => el.child(mark));
    }
    const rows = this.rows(t, width);
    if (this.reveal) this.scrollTo(cx);
    const group = this.below();
    this.kept = group?.id;
    return part.border_b(1).border_color(t.border).child(this.rule(t)).child(this.heading(t, width))
      .child(v_flex().id("inbox-room").flex_1().min_h(0).on_size_change((size, cx) => { this.room = size.height / (settings().zoom ?? 1); this.moved(cx); })
        .child(div().relative().flex_1().min_h(0)
          .child(v_flex().id("inbox-list").size_full().px(8).overflow_y_scrollbar().mode("hover").track_scroll(this.scroll).on_scroll_wheel((_e, cx) => afterScroll(cx, (cx) => this.moved(cx))).children(rows))
          .children(fades(t.chrome, this.fadesDrawn = this.edges(), LIST_FADE)))
        .when(Boolean(group), (el) => el.child(this.sendBar(t, group, width - SIDES_PX - INDENT_PX, true).px(16).pt(6).border_t(1).border_color(t.border))));
  }

  // The folded sidebar's mark: how many wait on you, or a check once nothing does.
  rail(t) {
    const answers = this.answers(), names = [...[answers.only, ...answers.stopped].filter(Boolean).map((k) => `${k.name} needs you`), ...answers.waiting.map((ask) => ask.title), ...answers.docs.map((doc) => doc.title)];
    const open = () => { localStorage.setItem(FOLDED, "false"); toggleSidebar(); };
    if (names.length) return railCell(t, "answer-count", `${TITLE}: ${firstFew(names)}`, open, number(t, names.length));
    return this.quiet(answers)?.kind === "clear" ? railCell(t, "answer-clear", CLEAR, open, svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2)) : null;
  }

  folded() { return listed(this.answers()) && localStorage.getItem(FOLDED) === "true"; }

  rows(t, width) {
    this.laid = [];
    // This computer's first, then the newest, so a name two sessions share goes to the likelier one.
    this.sessions = terminals().filter((k) => k.state === "live" && k.program?.agent).sort((a, b) => isRemote(a) - isRemote(b) || (b.created_ms ?? 0) - (a.created_ms ?? 0));
    if (this.folded()) return [];
    const now = Date.now(), room = width - SIDES_PX - INDENT_PX, { stopped, groups, docs, older } = this.answers(), row = (id, el, more) => el && this.lay(id, el, more);
    return [
      ...stopped.map((agent) => row(`stopped ${agent.address}`, this.stoppedRow(t, agent))),
      ...groups.flatMap((group) => [...group.asks.map((ask) => row(rowOf(group, ask), this.question(t, group, ask, room))), row(`send ${group.id}`, this.sendBar(t, group, room), { group })]).filter(Boolean),
      ...docs.map((doc, i) => { const apart = i === 0 && groups.length + stopped.length > 0; return row(`doc ${doc.path}`, this.doc(t, doc, now, apart, room), { margin: apart ? APART : 0 }); }),
      ...(older ? [row("older", this.older(t, older))] : []),
      ...(this.holding && hqTerminal() ? [row("holding", this.held(t, room), { margin: APART })] : []),
    ];
  }

  // The line over it carries a tint down behind its heading, as the Docs homepage has behind its
  // own: red while something needs you, green when all is clear, and none while neither is known.
  rule(t) {
    const answers = this.answers(), kind = this.quiet(answers)?.kind, needs = answers.open > 0;
    const line = div().id("rule-answer").flex_none().h(1).bg(t.border);
    return needs || kind === "clear" ? line.relative().child(wash(needsHue(t, needs), this.laid.length ? HEAD_PX : TINT, TINT_STRENGTH)) : line;
  }

  heading(t, width) {
    const answers = this.answers(), { groups, open } = answers, quiet = this.quiet(answers), closed = this.folded();
    const fold = listed(answers) ? (cx) => { localStorage.setItem(FOLDED, String(!closed)); cx.notify(); } : null;
    // A step darker than the others, since its tint takes the quiet gray under 4.5:1 in light.
    return heading(t, "answer", TITLE, { label: t.muted, count: quiet ? 0 : open, color: t.ansi9, closed, onClick: fold ?? (quiet?.go ? () => goTo(quiet.go) : null), extra: quiet && this.quietLine(t, quiet, width), end: [closed ? null : this.recommendAll(t, groups, open, width - SIDES_PX)] })
      .mx(8).mt(HEADING_TOP).mb(HEADING_BOTTOM);
  }

  // In the count's place, shorter on a narrow sidebar.
  quietLine(t, { kind, says, or = [], go }, width) {
    const clear = kind === "clear", room = width - SIDES_PX - GAP - (clear ? ICON + 4 : 0);
    const words = [says, ...or].find((some) => !twoLines(`${TITLE} ${some}`, TEXT, room).rest) ?? or.at(-1) ?? says, fits = words === says;
    return h_flex().id("inbox-quiet").min_w(0).gap(4).items_center().font_normal().when(!fits, (el) => el.tooltip(says))
      // It goes to the agent even where a click on the rest of the heading folds the rows.
      .when(Boolean(go), (el) => el.cursor_pointer().on_click((_e, cx) => { cx.stop_propagation(); goTo(go); }))
      .when(clear, (el) => el.child(svg(`${CHROME}/check.svg`).size(ICON).flex_none().text_color(t.ansi2)))
      .child(div().min_w(0).truncate().text_color(clear ? t.muted : kind === "agent" ? t.ansi9 : t.dim).child(words));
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
      .map(lights(t, "recommend-all", { color: t.selected })).hover((s) => s.text_color(t.foreground)).tooltip(`Pick ${picks}. Nothing goes out until you press Send.`)
      .on_click((_e, cx) => { cx.stop_propagation(); for (const [group] of left) this.answering.recommend(group); cx.notify(); }).child(label);
  }

  // Opens in place to its choices, one question at a time. One whose choices can't be read opens
  // its doc, or goes to HQ, where the answer is typed.
  // An agent stopped on a prompt, with what it asks. Its answer goes in its own terminal.
  stoppedRow(t, { address, name, says }) {
    return h_flex().id(`stopped-${address}`).px(8).py(6).gap(6).flex_none().items_start().rounded(RADIUS).cursor_pointer()
      .map(lights(t, `stopped-${address}`)).tooltip(`${says ? `${says} ` : ""}Go to ${name}`).on_click(() => goTo(address))
      .child(h_flex().w(ICON + 2).h(LINE_PX).flex_none().items_center().justify_center().child(stateMark(t, "blocked")))
      .child(v_flex().flex_1().min_w(0).child(line(name)).child(line(says ?? "Needs you").mt(2).text_color(t.ansi9)));
  }

  // Whose a row is, as { name, address }, so it carries the name that chat and the agents list use: the
  // session that asked, else a live one that calls the doc its plan, else the doc's own task folder.
  // Only a live session has an address to go to.
  owner(path, who, address) {
    const live = this.sessions, same = (label) => path && label?.replaceAll("\\", "/").toLowerCase() === path.toLowerCase();
    const said = address && live.find((k) => k.address === address);
    const plan = !who && live.find((k) => !isRemote(k) && same(labelPath(k.labels?.[PLAN_LABEL], userHome())));
    const name = who || (plan ? nameOf(plan) : "") || (path ? taskOf(path, userHome()) : "") || "", its = said || plan || live.find((k) => name && nameOf(k) === name);
    return { name, address: its?.address ?? null };
  }

  // A row's second line: whose it is, then what it says, on `most` lines. A click on the name goes to the
  // session. `color` is the words', and the name is always quieter or the same.
  says(t, id, { name, address }, words, room, { most = 2, color = t.muted } = {}) {
    const lead = words && name ? `${name} · ` : name, split = twoLines(`${lead}${words}`, TEXT, room);
    // A name too long to share the first line has it to itself.
    const [first, rest] = split.first.startsWith(lead.trim()) ? [split.first.slice(lead.length), split.rest] : ["", words];
    const label = name && div().id(`owner-${id}`).min_w(0).truncate().text_color(t.dim).child(name).tooltip(address ? `Go to ${name}` : name)
      .when(Boolean(address), (el) => el.cursor_pointer().hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); goTo(address); }));
    return v_flex().id(`says-${id}`).mt(2).text_color(color)
      .child(h_flex().h(LINE_PX).line_height(`${LINE_PX}px`).when(Boolean(label), (el) => el.child(label))
        .when(Boolean(label && words && (first || most === 1)), (el) => el.child(div().flex_none().whitespace_nowrap().text_color(t.dim).child("\u00a0· ")))
        .when(Boolean(first || (most === 1 && words)), (el) => el.child(div().flex_1().min_w(0).truncate().child(most === 1 ? words : first))))
      .when(most > 1 && Boolean(rest), (el) => el.child(line(rest)));
  }

  question(t, group, ask, room) {
    const { answering } = this, id = idOf(group, ask), name = nameOfAsk(group, ask), answer = answering.answer(ask), can = ask.options.length > 0, open = can && answering.opened === id;
    const { first, rest, cut } = twoLines(ask.title, TEXT, ask.path ? room - ICON - GAP : room), chosen = answer.pick ?? ask.options.find((o) => o.recommended)?.letter, option = ask.options.find((o) => o.letter === chosen);
    const owner = this.owner(ask.path, ask.who, ask.boardKey ? null : group.to.address);
    const tag = `${ask.id ?? ""}${chosen}`, named = option?.label ? `${tag}: ${option.label}` : tag, note = answer.note?.trim();
    const why = !option?.why ? "" : option.label ? `${/[.!?]$/.test(option.label) ? "" : "."} ${option.why}` : `: ${option.why}`;
    const words = answer.pick ? named : answer.words || note, done = Boolean(words) && !answer.sent && !answer.returned;
    // Its choices say the rest while they show.
    // Shorter on a sidebar where the lead would leave the choice no room on its line.
    const [picked, advised] = twoLines(`Recommended ${tag}: abcdef`, TEXT, room).rest ? ["Pick", "Rec"] : ["Your pick", "Recommended"];
    const says = answer.sent ? (open ? `Sent ${shortDay(answer.sent, Date.now())}${!answer.pick && answer.words ? `: ${answer.words}` : ""}` : `Sent ${answer.pick || answer.words ? `${words}${note ? `. ${note}` : ""}` : `your note: ${note}`}`) : open ? "" : answer.returned ? "Stopped with the same choices" : answer.pick ? `${picked} ${named}${note ? `. ${note}` : ""}` : note ? `Your note: ${note}` : chosen ? `${advised} ${named}${why}` : "";
    const under = twoLines(owner.name && says ? `${owner.name} · ${says}` : says, TEXT, room);
    const click = (cx) => {
      if (can) { answering.opened = open ? null : id; this.cards.reset(); if (!open) this.reveal = rowOf(group, ask); cx.notify(); return; }
      if (ask.path) openDoc(ask.path, ask); else goTo(group.to.address);
    };
    const row = h_flex().id(`question-row-${name}`).px(8).pt(6).pb(open ? 4 : 6).gap(6).items_start().rounded(RADIUS).cursor_pointer().map(lights(t, `question-row-${name}`))
        .when(open || !can, (el) => el.tooltip(open ? `${cut ? `${ask.title}. ` : ""}Hide the choices` : `${cut ? `${ask.title}. ` : ""}${under.cut ? `${says} ` : ""}${ask.path ? "Open its doc" : "Go to HQ"}`))
        .on_click((_e, cx) => click(cx))
        .child(answer.sent ? mark(svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2)) : ask.id ? asIcon(number(t, ask.id, done ? t.dim : t.ansi9), ask.id) : mark(svg("mods/tc-docs/file-text.svg").size(ICON).text_color(done ? t.dim : t.ansi9)))
        // Once answered its question is quiet, so what's left to answer stands out.
        .child(v_flex().flex_1().min_w(0).when(Boolean(answer.sent) || (done && !open), (el) => el.text_color(t.muted))
          .child(h_flex().items_start().gap(GAP).child(v_flex().flex_1().min_w(0).child(line(first)).when(Boolean(rest), (el) => el.child(line(rest)))).when(Boolean(ask.path), (el) => el.child(this.docButton(t, name, ask))))
          .child(this.says(t, name, owner, says, room, { color: done || answer.sent ? t.foreground : t.muted })));
    const last = this.lastNote(ask, answer);
    return v_flex().id(`question-${name}`).flex_none().child(open || !can ? row : this.cards.card(`question-${name}`, t, row, this.choicesCard(t, ask, answer), { beside: true }))
      .when(open, (el) => el.child(v_flex().pl(INDENT_PX).pb(6).gap(2)
        .children(ask.options.map((option) => this.choice(t, group, ask, option, name, answer.pick === option.letter, room - LETTER_PX - GAP - 8, answer)))
        .when(Boolean(answer.note?.trim()) && !(answer.sent && answer.pick), (box) => box.child(div().id(`note-${name}`).px(8).pt(2).line_height(`${LINE_PX}px`).text_color(t.muted).child(`Your note: ${answer.note.trim()}`)))
        .when(Boolean(last), (box) => box.child(div().id(`told-${name}`).px(8).pt(2).line_height(`${LINE_PX}px`).text_color(t.muted).child(last)))
        // Its doc has the whole reasons, and a box for an answer that isn't one of these.
        .when(Boolean(ask.path) && !this.besideSend(group, ask, room), (box) => box.child(this.docLink(t, name, ask, OWN_WORDS[0])))));
  }

  docLink(t, name, ask, words) {
    return h_flex().id(`question-doc-${name}`).px(8).py(5).rounded(RADIUS).cursor_pointer().text_color(t.accent)
      .map(lights(t, `question-doc-${name}`)).tooltip("Open its doc, with the full reasons and a box for your own words").on_click(() => openDoc(ask.path, ask))
      .child(div().w(LETTER_PX + GAP).flex_none()).child(line(words).flex_1().min_w(0));
  }

  // In sight whether or not its choices are, since a click on the row only shows those.
  docButton(t, name, ask) {
    return h_flex().id(`question-open-${name}`).h(LINE_PX + 4).my(-2).px(4).mx(-4).flex_none().items_center().rounded(RADIUS).cursor_pointer().text_color(t.muted).tooltip("Open its doc at this question")
      .map(lights(t, `question-open-${name}`, { color: t.selected })).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => { cx.stop_propagation(); openDoc(ask.path, ask); })
      .child(svg("mods/tc-docs/file-text.svg").size(ICON));
  }

  // What was said to the round before this one, which went, so it's no answer to this one.
  lastNote(ask, answer) { const told = !answer.sent && this.answering.told(ask); return told ? `Your last note, sent ${shortDay(told.at, Date.now())}: ${told.text}` : null; }

  // What resting on a closed question shows: all of it, with each choice's whole reason.
  choicesCard(t, ask, answer) {
    const last = this.lastNote(ask, answer);
    return v_flex().gap(10).child(v_flex().child(div().font_semibold().child(ask.id ? `${ask.id}. ${ask.title}` : ask.title)).child(div().text_color(t.dim).child(`Asked by ${ask.who}`)))
      .children(ask.options.map((option) => h_flex().gap(GAP).items_start()
        .child(div().w(LETTER_PX).flex_none().text_color(t.dim).child(option.letter))
        .child(v_flex().flex_1().min_w(0)
          .child(h_flex().gap(GAP).items_start().child(div().flex_1().min_w(0).when(Boolean(option.label), (el) => el.font_medium()).child(option.label || whole(option)))
            .when(option.recommended || answer.pick === option.letter, (el) => el.child(div().flex_none().text_color(t.dim).child(answer.pick === option.letter ? "Your pick" : "Recommended"))))
          .when(Boolean(option.label && option.why), (el) => el.child(div().text_color(t.muted).child(whole(option)))))))
      .when(Boolean(answer.note?.trim()), (el) => el.child(div().text_color(t.muted).child(`Your note: ${answer.note.trim()}`)))
      .when(Boolean(last), (el) => el.child(div().text_color(t.muted).child(last)));
  }

  choice(t, group, ask, option, name, on, room, { sent, note }) {
    const only = option.label || option.why, locked = this.answering.sending(group), picked = Boolean(sent) && on, beside = option.recommended && !picked && !twoLines(only, TEXT, room - TAG_PX).rest, first = option.why || only;
    // Shortened where the whole word would be left on a line by itself.
    const lead = !option.recommended || beside || picked ? "" : twoLines(`Recommended: ${first}`, TEXT, room).first.length > "Recommended:".length ? "Recommended: " : "Rec: ";
    // This is where you choose, so nothing here is cut.
    const wrapped = (text) => div().min_w(0).line_height(`${LINE_PX}px`).child(text), why = option.label && option.why ? lead + option.why : "";
    return h_flex().id(`choice-${name}-${option.letter}`).px(7).py(4).gap(GAP).items_start().rounded(RADIUS)
      // A pick is outlined as Docs outlines it, since the fill alone is what any selected row has.
      .border_1().border_color(`${t.foreground}00`)
      .when(!locked, (el) => el.map(lights(t, `choice-${name}-${option.letter}`, { radius: RADIUS - 1, color: on ? NO_FILL : t.hover })))
      .relative().child(div().id(`choice-${name}-${option.letter}-picked`).absolute().top(-1).left(-1).right(-1).bottom(-1).rounded(RADIUS).border_1().border_color(`${t.foreground}90`).bg(t.selected).opacity(on ? 1 : 0).transition("opacity", PICK))
      .when(Boolean(sent) && !on, (el) => el.opacity(0.6)) // As Docs quiets what wasn't picked.
      .when(Boolean(option.more), (el) => el.tooltip(option.more))
      .when(!locked, (el) => el.cursor_pointer().on_click((_e, cx) => { 
        this.answering.pick(group, ask, option.letter);
        // The Send button's room comes off the list, which could cover this question. Only a pick asks for
        // that: the button also comes and goes as the list scrolls, and following it would fight the wheel.
        if (!this.kept) this.reveal = rowOf(group, ask);
        cx.notify();
      }))
      // On the line its words start, so it shares their baseline. A ring around it drew soft at this size.
      .child(line(option.letter).w(LETTER_PX).flex_none().text_color(on ? t.foreground : t.dim).when(on, (el) => el.font_semibold()))
      .child(v_flex().flex_1().min_w(0)
        // A choice can be a whole sentence with no name, which would be a lot of bold.
        .child(h_flex().gap(GAP).items_start().child(wrapped(why ? only : lead + only).flex_1().when(Boolean(option.label), (el) => el.font_medium())).when(beside, (el) => el.child(line("Recommended").flex_none().text_color(t.dim)))
          .when(picked, (el) => el.child(h_flex().h(LINE_PX).flex_none().gap(4).items_center().child(svg(`${CHROME}/check.svg`).size(ICON).text_color(t.ansi2)).child(line("Picked").font_medium()))))
        .when(Boolean(why), (el) => el.child(wrapped(why).text_color(t.muted)))
        .when(picked && Boolean(note?.trim()), (el) => el.child(wrapped(`Your note: ${note.trim()}`).id(`note-${name}`).mt(4))));
  }

  // What the button under a group's questions says, the longest of these its line has room for, and all of it for resting on it.
  sendWords(group, room) {
    const { answering } = this, waiting = answering.waiting(group), to = ` to ${group.to.name}`, ids = waiting.map((ask) => `${ask.id ?? ""}${answering.answer(ask).pick ?? ""}`).join(" ");
    const named = waiting.length && waiting.every((ask) => ask.id) ? [`Send ${ids}${to}`, `Send ${ids}`] : [], counted = `Send ${waiting.length === 1 ? "answer" : `${waiting.length} answers`}`;
    // The bar is as wide as a row with no icon.
    return { words: [...named, `${counted}${to}`].find((words) => !twoLines(words, TEXT, room + INDENT_PX - BUTTON_PX).rest) ?? counted, whole: named[0] ?? `${counted}${to}` };
  }
  // The words of the link under the last question's choices when it goes beside the button that sends
  // them, or null where even the short ones don't fit and it keeps a line of its own.
  besideSend(group, ask, room) {
    if (ask !== group.asks.at(-1) || !ask.path || this.answering.opened !== idOf(group, ask) || !(this.answering.waiting(group).length || this.answering.sending(group))) return null;
    // The bar starts 8 further left than the link does.
    const left = room + 8 - BUTTON_PX - textPx(this.sendWords(group, room).words, TEXT) - GAP - LINK_SIDES;
    return OWN_WORDS.find((words) => textPx(words, TEXT) <= left) ?? null;
  }

  // Under a group's questions once something is picked: one button, with what goes out and to whom.
  // `alone` is for the one kept at the bottom edge, away from the questions.
  sendBar(t, group, room, alone = false) {
    const { answering } = this, waiting = answering.waiting(group), sending = answering.sending(group), failed = answering.failed?.group === group.id ? answering.failed.text : null;
    if (!waiting.length && !sending && !failed) return null;
    const { words, whole } = this.sendWords(group, room), last = group.asks.at(-1), link = !alone && last ? this.besideSend(group, last, room) : null;
    return v_flex().id(`send-bar-${group.id}`).flex_none().px(8).pt(4).pb(8).gap(6)
      .when(waiting.length > 0 || sending, (bar) => bar.child(h_flex().gap(GAP).items_center().justify_end().when(Boolean(link), (el) => el.child(this.docLink(t, nameOfAsk(group, last), last, link).ml(INDENT_PX - 8).flex_1().min_w(0)))
        .child(h_flex().id(`send-${group.id}`).h(ROW).px(11).max_w_full().when(Boolean(link), (b) => b.flex_none()).items_center().rounded(RADIUS).font_medium().bg(t.solid).text_color(t.solid_foreground)
        .when(sending, (b) => b.opacity(0.6)).when(!sending, (b) => b.cursor_pointer().tooltip(whole).map(lights(t, `send-${group.id}${alone ? "-kept" : ""}`, { color: `${t.background}24`, press: `${t.background}3d` })).active((s) => s.top(1)).on_click((_e, cx) => { cx.spawn((cx) => answering.send(group, cx)); }))
        .child(div().min_w(0).truncate().child(sending ? "Sending…" : words)))))
      .when(Boolean(failed), (el) => el.child(div().id(`send-failed-${group.id}`).text_color(t.ansi9).line_height(`${LINE_PX}px`).child(failed)));
  }

  doc(t, doc, now, apart, room) {
    // One sent back and asked again says so, since the doc's own line is from before the answers.
    const asked = (shared(DOC_QUESTIONS) ?? []).find((one) => one.path === doc.path), asker = asked?.to, owner = this.owner(doc.path, asker?.name, asker?.address);
    const back = asked ? asked.questions.filter((q) => q.id && answersTo(asked).said[q.key]?.returned).map((q) => q.id) : [];
    const ask = back.length ? `Stopped with the same choices for ${back.join(" and ")}` : doc.ask.replaceAll("`", "");
    return h_flex().id(`needs-${doc.path}`).px(8).py(6).gap(6).when(apart, (el) => el.mt(APART)).flex_none().items_start().rounded(RADIUS).cursor_pointer()
      .map(lights(t, `needs-${doc.path}`)).tooltip(`${owner.name ? `${owner.name}: ` : ""}${doc.title}. ${ask}`).on_click(() => openDoc(doc.path))
      .child(mark(svg("mods/tc-docs/file-text.svg").size(ICON).text_color(t.ansi9))) // Red as it is in Docs, since blue is for what's new.
      .child(v_flex().flex_1().min_w(0)
        .child(h_flex().gap(GAP).child(line(doc.title).flex_1().min_w(0)).child(line(shortDay(doc.at, now)).flex_none().text_color(t.dim)))
        .child(this.says(t, doc.path, owner, ask, room, { most: 1 })));
  }

  // HQ holding new work back, like for a usage limit. Quiet, since nothing here asks for anything.
  held(t, room) {
    // Until when is the part that matters, so on a narrow sidebar the words before it go first.
    const says = [`Holding new work ${this.holding}`, `Holding ${this.holding}`].find((words) => textPx(words, TEXT) <= room) ?? this.holding;
    return h_flex().id("holding").mt(APART).h(ROW).px(8).gap(GAP).flex_none().items_center().text_color(t.dim)
      .child(svg("mods/tc-side/circle-pause.svg").size(ICON).flex_none()).child(div().flex_1().min_w(0).truncate().child(says))
      .tooltip(`HQ starts nothing new ${this.holding}. What's running carries on.`);
  }

  // Docs that asked before yesterday, in one quiet line the red count leaves out: a reminder, and
  // the way to them.
  older(t, count) {
    return h_flex().id("older-docs").h(ROW).px(8).gap(GAP).flex_none().items_center().rounded(RADIUS).cursor_pointer().text_color(t.dim)
      .map(lights(t, "older-docs")).tooltip("Docs that asked you something before yesterday").on_click(() => openList())
      .child(div().w(ICON).flex_none()).child(`${count} older waiting`);
  }
}

// What HQ says in its `holding` file while it starts nothing new, like "until 3:40pm". Null without one.
export const heldFor = (file) => file?.split("\n")[0].trim().slice(0, 80) || null;
// Whether it has rows to fold.
const listed = ({ stopped, groups, docs, older }) => stopped.length + groups.length + docs.length + older > 0;
const idOf = (group, ask) => `${group.id}|${ask.boardKey ?? ask.key}`;
// Its row in the list, named as the row's element is, which its words aren't in.
const rowOf = (group, ask) => `question ${nameOfAsk(group, ask)}`;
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
// At one question, for a row that has one.
const openDoc = (path, ask = null) => run(`tc-docs.read=${path}${ask ? `#${ask.id ?? ask.key}` : ""}`);
